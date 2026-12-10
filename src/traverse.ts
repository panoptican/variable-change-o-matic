/** Shared traversal, including hidden instance descendants on every page. */
export interface ProgressDetail {
  /** "collecting" gathers each page's layers; "inspecting" reads their bindings. */
  phase: 'collecting' | 'inspecting';
  pageName: string;
  pageIndex: number;
  pageCount: number;
}

export interface ProgressCallback {
  (scanned: number, total: number, detail?: ProgressDetail): void;
}

/** Set `canceled` from outside to stop a walk at its next yield. */
export interface CancelToken {
  canceled: boolean;
}

export class CanceledError extends Error {
  constructor() {
    super('Canceled');
  }
}

type Page = { name?: string; children: readonly SceneNode[]; findAll?: () => SceneNode[]; loadAsync?: () => Promise<void> };

export function withHiddenInstanceChildren<T>(run: () => T): T {
  const previous = figma.skipInvisibleInstanceChildren;
  figma.skipInvisibleInstanceChildren = false;
  try {
    return run();
  } finally {
    figma.skipInvisibleInstanceChildren = previous;
  }
}

export async function withHiddenInstanceChildrenAsync<T>(run: () => Promise<T>): Promise<T> {
  const previous = figma.skipInvisibleInstanceChildren;
  figma.skipInvisibleInstanceChildren = false;
  try {
    return await run();
  } finally {
    figma.skipInvisibleInstanceChildren = previous;
  }
}

export async function loadAllPages(): Promise<void> {
  if (typeof figma.loadAllPagesAsync === 'function') {
    await figma.loadAllPagesAsync();
    return;
  }
  const pages = figma.root.children as readonly Page[];
  for (const page of pages) {
    if (typeof page.loadAsync === 'function') await page.loadAsync();
  }
}

/**
 * Every descendant of one page, depth first. Figma's native findAll() is much faster
 * than reading `children` layer by layer from JavaScript; the manual walk is the
 * fallback for runtimes (and test fakes) without it.
 */
function pageDescendants(page: Page): SceneNode[] {
  if (typeof page.findAll === 'function') return page.findAll();
  const nodes: SceneNode[] = [];
  const stack: SceneNode[] = [...page.children].reverse();
  while (stack.length) {
    const node = stack.pop()!;
    nodes.push(node);
    if ('children' in node) {
      for (let index = node.children.length - 1; index >= 0; index--) stack.push(node.children[index]);
    }
  }
  return nodes;
}

export function* allNodes(): Generator<SceneNode> {
  const previous = figma.skipInvisibleInstanceChildren;
  figma.skipInvisibleInstanceChildren = false;
  try {
    const pages = figma.root.children as readonly Page[];
    for (const page of pages) yield* pageDescendants(page);
  } finally {
    figma.skipInvisibleInstanceChildren = previous;
  }
}

const yieldToUI = () => new Promise(resolve => setTimeout(resolve, 0));

export async function walkAllNodes(
  visitor: (node: SceneNode) => void | Promise<void>,
  onProgress?: ProgressCallback,
  cancel?: CancelToken,
): Promise<void> {
  // Keep hidden instance children accessible across both gathering and inspection; when
  // skipInvisibleInstanceChildren is true in Figma, hidden instance sublayers report
  // removed === true and throw on property reads.
  return withHiddenInstanceChildrenAsync(async () => {
    const pages = figma.root.children as readonly Page[];
    const pageCount = pages.length;
    const checkCancel = () => {
      if (cancel?.canceled) throw new CanceledError();
    };

    // Collect page by page so the panel can name the page while Figma loads and gathers its layers.
    const perPage: { name: string; nodes: SceneNode[] }[] = [];
    let total = 0;
    for (let pageIndex = 0; pageIndex < pageCount; pageIndex++) {
      const page = pages[pageIndex];
      const name = page.name ?? `Page ${pageIndex + 1}`;
      onProgress?.(0, total, { phase: 'collecting', pageName: name, pageIndex, pageCount });
      await yieldToUI();
      checkCancel();
      if (typeof page.loadAsync === 'function') {
        await page.loadAsync();
        checkCancel();
      }
      const nodes = pageDescendants(page);
      total += nodes.length;
      perPage.push({ name, nodes });
    }

    let scanned = 0;
    let lastYield = Date.now();
    for (let pageIndex = 0; pageIndex < perPage.length; pageIndex++) {
      const { name, nodes } = perPage[pageIndex];
      const detail: ProgressDetail = { phase: 'inspecting', pageName: name, pageIndex, pageCount };
      onProgress?.(scanned, total, detail);
      for (const node of nodes) {
        // Layers were collected before earlier yields; skip any deleted since then.
        if (!node.removed) await visitor(node);
        scanned++;
        if (Date.now() - lastYield > 16) {
          onProgress?.(scanned, total, detail);
          await yieldToUI();
          checkCancel();
          lastYield = Date.now();
        }
      }
    }
    const last = perPage[perPage.length - 1];
    onProgress?.(scanned, total, last && { phase: 'inspecting', pageName: last.name, pageIndex: perPage.length - 1, pageCount });
  });
}
