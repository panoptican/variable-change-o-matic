import { walkAllNodes } from "./traverse";

export interface MergeResult {
  replacedCount: number;
  replacedPerVariable: Record<string, number>;
  deletedCount: number;
  warnings: string[];
}

const PAINT_PROPS = new Set(["fills", "strokes"]);
const EFFECT_PROP = "effects";
const LAYOUT_GRID_PROP = "layoutGrids";

function replaceArrayBindings(
  node: SceneNode,
  prop: string,
  bindings: any[],
  keepVar: Variable,
  mergeIds: Set<string>,
  perVariable: Record<string, number>,
): number {
  let replaced = 0;

  if (PAINT_PROPS.has(prop) && prop in node) {
    const arr = [...(node as any)[prop]] as Paint[];
    let changed = false;
    for (let i = 0; i < bindings.length; i++) {
      const item = bindings[i];
      if (item && typeof item === "object" && "id" in item && mergeIds.has(item.id)) {
        try {
          const oldPaint = arr[i] as SolidPaint;
          const newPaint = figma.variables.setBoundVariableForPaint(oldPaint, "color", keepVar);
          arr[i] = newPaint;
          changed = true;
          replaced++;
          perVariable[item.id] = (perVariable[item.id] || 0) + 1;
        } catch { /* skip unsupported paint */ }
      }
    }
    if (changed) {
      (node as any)[prop] = arr;
    }
  } else if (prop === EFFECT_PROP && "effects" in node) {
    const arr = [...(node as BlendMixin).effects];
    let changed = false;
    for (let i = 0; i < arr.length; i++) {
      const effect = arr[i] as any;
      const ebv = effect.boundVariables;
      if (!ebv) continue;
      for (const [field, alias] of Object.entries(ebv)) {
        if (alias && typeof alias === "object" && "id" in (alias as any) && mergeIds.has((alias as any).id)) {
          try {
            arr[i] = figma.variables.setBoundVariableForEffect(arr[i], field as any, keepVar);
            changed = true;
            replaced++;
            perVariable[(alias as any).id] = (perVariable[(alias as any).id] || 0) + 1;
          } catch { /* skip unsupported effect field */ }
        }
      }
    }
    if (changed) {
      (node as BlendMixin).effects = arr;
    }
  } else if (prop === LAYOUT_GRID_PROP && "layoutGrids" in node) {
    const arr = [...(node as FrameMixin).layoutGrids];
    let changed = false;
    for (let i = 0; i < arr.length; i++) {
      const grid = arr[i] as any;
      const gbv = grid.boundVariables;
      if (!gbv) continue;
      for (const [field, alias] of Object.entries(gbv)) {
        if (alias && typeof alias === "object" && "id" in (alias as any) && mergeIds.has((alias as any).id)) {
          try {
            arr[i] = figma.variables.setBoundVariableForLayoutGrid(arr[i], field as any, keepVar);
            changed = true;
            replaced++;
            perVariable[(alias as any).id] = (perVariable[(alias as any).id] || 0) + 1;
          } catch { /* skip unsupported grid field */ }
        }
      }
    }
    if (changed) {
      (node as FrameMixin).layoutGrids = arr;
    }
  }

  return replaced;
}

function replaceBindings(node: SceneNode, keepId: string, mergeIds: Set<string>, perVariable: Record<string, number>): number {
  let replaced = 0;
  const bv = (node as any).boundVariables;
  if (!bv) return replaced;

  const keepVar = figma.variables.getVariableById(keepId);
  if (!keepVar) return replaced;

  for (const [prop, binding] of Object.entries(bv)) {
    if (Array.isArray(binding)) {
      replaced += replaceArrayBindings(node, prop, binding, keepVar, mergeIds, perVariable);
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
