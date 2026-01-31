/**
 * Shared node traversal utility used by both scan and replace engines.
 * Walks all nodes across all pages in the file.
 */

export function walkAllNodes(visitor: (node: SceneNode) => void): void {
  figma.skipInvisibleInstanceChildren = false;

  for (const page of figma.root.children) {
    for (const child of page.children) {
      walkNode(child, visitor);
    }
  }
}

function walkNode(node: SceneNode, visitor: (node: SceneNode) => void): void {
  visitor(node);
  if ("children" in node) {
    for (const child of (node as ChildrenMixin).children) {
      walkNode(child as SceneNode, visitor);
    }
  }
}
