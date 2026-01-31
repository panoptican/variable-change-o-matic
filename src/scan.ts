import { walkAllNodes } from "./traverse";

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

export function scanFile(): ReferenceCounts {
  const counts: ReferenceCounts = new Map();

  walkAllNodes((node) => {
    extractBindings(node, counts);
  });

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
