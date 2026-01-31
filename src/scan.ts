export type ReferenceCounts = Map<string, number>;

function extractBindings(node: SceneNode, counts: ReferenceCounts) {
  const bv = (node as any).boundVariables;
  if (!bv) return;

  for (const [_prop, binding] of Object.entries(bv)) {
    if (Array.isArray(binding)) {
      // Array properties like fills, strokes — each item may have a binding
      for (const item of binding) {
        if (item && typeof item === "object" && "id" in item) {
          counts.set(item.id, (counts.get(item.id) || 0) + 1);
        }
      }
    } else if (binding && typeof binding === "object" && "id" in binding) {
      counts.set((binding as any).id, (counts.get((binding as any).id) || 0) + 1);
    }
  }
}

function walkNode(node: SceneNode, counts: ReferenceCounts) {
  extractBindings(node, counts);
  if ("children" in node) {
    for (const child of (node as ChildrenMixin).children) {
      walkNode(child as SceneNode, counts);
    }
  }
}

export function scanFile(): ReferenceCounts {
  figma.skipInvisibleInstanceChildren = false;

  const counts: ReferenceCounts = new Map();

  for (const page of figma.root.children) {
    for (const child of page.children) {
      walkNode(child, counts);
    }
  }

  return counts;
}

export function referenceCountsToRecord(counts: ReferenceCounts): Record<string, number> {
  const result: Record<string, number> = {};
  for (const [id, count] of counts) {
    result[id] = count;
  }
  return result;
}

export function recordToReferenceCounts(record: Record<string, number>): ReferenceCounts {
  return new Map(Object.entries(record));
}
