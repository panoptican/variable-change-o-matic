export interface MergeResult {
  replacedCount: number;
  deletedCount: number;
}

function replaceBindings(node: SceneNode, keepId: string, mergeIds: Set<string>): number {
  let replaced = 0;
  const bv = (node as any).boundVariables;
  if (!bv) return replaced;

  const keepVar = figma.variables.getVariableById(keepId);
  if (!keepVar) return replaced;

  for (const [prop, binding] of Object.entries(bv)) {
    if (Array.isArray(binding)) {
      for (let i = 0; i < binding.length; i++) {
        const item = binding[i];
        if (item && typeof item === "object" && "id" in item && mergeIds.has(item.id)) {
          // Replace array binding (fills, strokes)
          try {
            (node as any).setBoundVariable(prop, i, keepVar);
            replaced++;
          } catch {
            // Some properties may not support indexed setBoundVariable
          }
        }
      }
    } else if (binding && typeof binding === "object" && "id" in binding && mergeIds.has((binding as any).id)) {
      try {
        (node as any).setBoundVariable(prop, keepVar);
        replaced++;
      } catch {
        // Skip unsupported properties
      }
    }
  }

  if ("children" in node) {
    for (const child of (node as ChildrenMixin).children) {
      replaced += replaceBindings(child as SceneNode, keepId, mergeIds);
    }
  }

  return replaced;
}

export function executeMerge(keepId: string, mergeIds: string[]): MergeResult {
  figma.skipInvisibleInstanceChildren = false;

  const keepVar = figma.variables.getVariableById(keepId);
  if (!keepVar) throw new Error("Keep variable not found");

  // Type-compatibility check
  for (const id of mergeIds) {
    const v = figma.variables.getVariableById(id);
    if (v && v.resolvedType !== keepVar.resolvedType) {
      throw new Error(`Type mismatch: cannot merge ${v.resolvedType} variable "${v.name}" into ${keepVar.resolvedType} variable "${keepVar.name}"`);
    }
  }

  const mergeSet = new Set(mergeIds);
  let replacedCount = 0;

  // Replace all bindings across all pages
  for (const page of figma.root.children) {
    for (const child of page.children) {
      replacedCount += replaceBindings(child, keepId, mergeSet);
    }
  }

  // Delete merged variables
  let deletedCount = 0;
  for (const id of mergeIds) {
    const v = figma.variables.getVariableById(id);
    if (v) {
      try {
        v.remove();
        deletedCount++;
      } catch {
        // Variable may still be in use somewhere we couldn't replace
      }
    }
  }

  return { replacedCount, deletedCount };
}
