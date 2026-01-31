import { walkAllNodes } from "./traverse";

export interface MergeResult {
  replacedCount: number;
  replacedPerVariable: Record<string, number>;
  deletedCount: number;
  warnings: string[];
}

function replaceBindings(node: SceneNode, keepId: string, mergeIds: Set<string>, perVariable: Record<string, number>): number {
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
          try {
            (node as any).setBoundVariable(prop, i, keepVar);
            replaced++;
            perVariable[item.id] = (perVariable[item.id] || 0) + 1;
          } catch {
            // Some properties may not support indexed setBoundVariable
          }
        }
      }
    } else if (binding && typeof binding === "object" && "id" in binding && mergeIds.has((binding as any).id)) {
      try {
        (node as any).setBoundVariable(prop, keepVar);
        replaced++;
        const id = (binding as any).id;
        perVariable[id] = (perVariable[id] || 0) + 1;
      } catch {
        // Skip unsupported properties
      }
    }
  }

  return replaced;
}

export function executeMerge(keepId: string, mergeIds: string[]): MergeResult {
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
  const replacedPerVariable: Record<string, number> = {};
  const warnings: string[] = [];

  walkAllNodes((node) => {
    replacedCount += replaceBindings(node, keepId, mergeSet, replacedPerVariable);
  });

  let deletedCount = 0;
  for (const id of mergeIds) {
    const v = figma.variables.getVariableById(id);
    if (v) {
      try {
        v.remove();
        deletedCount++;
      } catch (e) {
        warnings.push(`Could not delete "${v.name}": ${e}. It may be referenced by a style.`);
      }
    }
  }

  return { replacedCount, replacedPerVariable, deletedCount, warnings };
}
