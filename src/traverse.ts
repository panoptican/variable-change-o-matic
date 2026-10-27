/** Shared traversal, including hidden instance descendants on every page. */
export interface ProgressCallback {
  (scanned: number, total: number): void;
}

export function* allNodes(): Generator<SceneNode> {
  const previous = figma.skipInvisibleInstanceChildren;
  figma.skipInvisibleInstanceChildren = false;
  try {
    const stack: SceneNode[] = [];
    for (const page of figma.root.children) stack.push(...page.children);
    while (stack.length) {
      const node = stack.pop()!;
      yield node;
      if ('children' in node) {
        for (let index = node.children.length - 1; index >= 0; index--) stack.push(node.children[index]);
      }
    }
  } finally {
    figma.skipInvisibleInstanceChildren = previous;
  }
}

export async function walkAllNodes(visitor: (node: SceneNode) => void, onProgress?: ProgressCallback): Promise<void> {
  let total = 0;
  for (const _node of allNodes()) total++;
  let scanned = 0;
  let lastYield = Date.now();
  for (const node of allNodes()) {
    visitor(node);
    scanned++;
    if (Date.now() - lastYield > 16) {
      onProgress?.(scanned, total);
      await new Promise(resolve => setTimeout(resolve, 0));
      lastYield = Date.now();
    }
  }
  onProgress?.(scanned, total);
}
