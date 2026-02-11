/**
 * Shared node traversal utility used by both scan and replace engines.
 * Walks all nodes across all pages in the file.
 */

export interface ProgressCallback {
  (scanned: number, total: number): void;
}

export async function walkAllNodes(
  visitor: (node: SceneNode) => void,
  onProgress?: ProgressCallback
): Promise<void> {
  figma.skipInvisibleInstanceChildren = false;

  const stack: SceneNode[] = [];
  for (const page of figma.root.children) {
    for (const child of page.children) {
      stack.push(child);
    }
  }

  const totalNodes = countTotalNodes(stack);
  let scannedCount = 0;
  let lastYieldTime = Date.now();

  while (stack.length > 0) {
    const node = stack.pop()!;
    visitor(node);
    scannedCount++;

    if ("children" in node) {
      for (let i = (node as ChildrenMixin).children.length - 1; i >= 0; i--) {
        stack.push((node as ChildrenMixin).children[i] as SceneNode);
      }
    }

    if (Date.now() - lastYieldTime > 16) {
      if (onProgress) {
        onProgress(scannedCount, totalNodes);
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
      lastYieldTime = Date.now();
    }
  }

  if (onProgress) {
    onProgress(scannedCount, totalNodes);
  }
}

function countTotalNodes(initialStack: SceneNode[]): number {
  let count = 0;
  const stack = [...initialStack];

  while (stack.length > 0) {
    const node = stack.pop()!;
    count++;

    if ("children" in node) {
      for (const child of (node as ChildrenMixin).children) {
        stack.push(child as SceneNode);
      }
    }
  }

  return count;
}
