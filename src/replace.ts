import { walkAllNodes, type ProgressCallback } from "./traverse";
import {
  hasBoundVariables,
  hasLayoutGrids,
  hasFills,
  hasStrokes,
  hasEffects,
  isBoundVariableAlias,
  isPaintWithBoundVariables,
  isEffectWithBoundVariables,
  isLayoutGridWithBoundVariables,
  type VariableAlias,
} from "./type-guards";

export interface MergeResult {
  replacedCount: number;
  replacedPerVariable: Record<string, number>;
  deletedCount: number;
  warnings: string[];
}

const PAINT_PROPS = new Set(["fills", "strokes"]);
const EFFECT_PROP = "effects";
const LAYOUT_GRID_PROP = "layoutGrids";

function getNodeName(node: SceneNode): string {
  return "name" in node ? node.name : "unnamed";
}

function safeGetVariable(id: string): Variable | null {
  try {
    return figma.variables.getVariableById(id);
  } catch (e) {
    console.warn(`Failed to get variable ${id}:`, e);
    return null;
  }
}

function replacePaintBindings(
  node: SceneNode,
  prop: string,
  bindings: VariableAlias[],
  keepVar: Variable,
  mergeIds: Set<string>,
  perVariable: Record<string, number>,
  warnings: string[],
): number {
  let replaced = 0;
  
  if (prop === "fills" && hasFills(node)) {
    if (node.fills === figma.mixed) return replaced;
    const arr = [...node.fills];
    let changed = false;
    const len = Math.min(bindings.length, arr.length);

    for (let i = 0; i < len; i++) {
      const item = bindings[i];
      const paint = arr[i];

      if (isBoundVariableAlias(item) && mergeIds.has(item.id)) {
        try {
          if (paint.type === "SOLID") {
            const newPaint = figma.variables.setBoundVariableForPaint(paint as SolidPaint, "color", keepVar);
            arr[i] = newPaint;
            changed = true;
            replaced++;
            perVariable[item.id] = (perVariable[item.id] || 0) + 1;
          }
        } catch (e) {
          warnings.push(`Node "${getNodeName(node)}", ${prop}[${i}].color: ${e}`);
          console.warn(`Failed to replace ${prop}[${i}].color on node "${getNodeName(node)}":`, e);
        }
      }

      if (isPaintWithBoundVariables(paint) && paint.boundVariables && paint.boundVariables.gradientStops) {
        const gradientStops = paint.boundVariables.gradientStops;

        for (let stopIndex = 0; stopIndex < gradientStops.length; stopIndex++) {
          const stopBinding = gradientStops[stopIndex];
          const colorBinding = stopBinding && stopBinding.color;
          if (isBoundVariableAlias(colorBinding) && mergeIds.has(colorBinding.id)) {
            try {
              const setBoundVarFunc = (figma.variables.setBoundVariableForPaint as any);
              arr[i] = setBoundVarFunc(
                arr[i],
                "color",
                keepVar,
                { field: "gradientStops", index: stopIndex, subfield: "color" }
              );
              changed = true;
              replaced++;
              perVariable[colorBinding.id] = (perVariable[colorBinding.id] || 0) + 1;
            } catch (e) {
              warnings.push(`Node "${getNodeName(node)}", ${prop}[${i}].gradientStops[${stopIndex}].color: ${e}`);
              console.warn(`Failed to replace ${prop}[${i}].gradientStops[${stopIndex}].color on node "${getNodeName(node)}":`, e);
            }
          }
        }
      }
    }

    if (changed) {
      node.fills = arr;
    }
  } else if (prop === "strokes" && hasStrokes(node)) {
    const arr = [...node.strokes];
    let changed = false;
    const len = Math.min(bindings.length, arr.length);

    for (let i = 0; i < len; i++) {
      const item = bindings[i];
      const paint = arr[i];

      if (isBoundVariableAlias(item) && mergeIds.has(item.id)) {
        try {
          if (paint.type === "SOLID") {
            const newPaint = figma.variables.setBoundVariableForPaint(paint as SolidPaint, "color", keepVar);
            arr[i] = newPaint;
            changed = true;
            replaced++;
            perVariable[item.id] = (perVariable[item.id] || 0) + 1;
          }
        } catch (e) {
          warnings.push(`Node "${getNodeName(node)}", ${prop}[${i}].color: ${e}`);
          console.warn(`Failed to replace ${prop}[${i}].color on node "${getNodeName(node)}":`, e);
        }
      }

      if (isPaintWithBoundVariables(paint) && paint.boundVariables && paint.boundVariables.gradientStops) {
        const gradientStops = paint.boundVariables.gradientStops;

        for (let stopIndex = 0; stopIndex < gradientStops.length; stopIndex++) {
          const stopBinding = gradientStops[stopIndex];
          const colorBinding = stopBinding && stopBinding.color;
          if (isBoundVariableAlias(colorBinding) && mergeIds.has(colorBinding.id)) {
            try {
              const setBoundVarFunc = (figma.variables.setBoundVariableForPaint as any);
              arr[i] = setBoundVarFunc(
                arr[i],
                "color",
                keepVar,
                { field: "gradientStops", index: stopIndex, subfield: "color" }
              );
              changed = true;
              replaced++;
              perVariable[colorBinding.id] = (perVariable[colorBinding.id] || 0) + 1;
            } catch (e) {
              warnings.push(`Node "${getNodeName(node)}", ${prop}[${i}].gradientStops[${stopIndex}].color: ${e}`);
              console.warn(`Failed to replace ${prop}[${i}].gradientStops[${stopIndex}].color on node "${getNodeName(node)}":`, e);
            }
          }
        }
      }
    }

    if (changed) {
      node.strokes = arr;
    }
  }

  return replaced;
}

function replaceArrayBindings(
  node: SceneNode,
  prop: string,
  bindings: VariableAlias[],
  keepVar: Variable,
  mergeIds: Set<string>,
  perVariable: Record<string, number>,
  warnings: string[],
): number {
  let replaced = 0;

  if (PAINT_PROPS.has(prop)) {
    replaced += replacePaintBindings(node, prop, bindings, keepVar, mergeIds, perVariable, warnings);
  } else if (prop === EFFECT_PROP && hasEffects(node)) {
    const arr = [...node.effects];
    let changed = false;
    for (let i = 0; i < arr.length; i++) {
      const effect = arr[i];
      if (!isEffectWithBoundVariables(effect) || !effect.boundVariables) continue;
      
      for (const [field, alias] of Object.entries(effect.boundVariables)) {
        if (isBoundVariableAlias(alias) && mergeIds.has(alias.id)) {
          try {
            arr[i] = figma.variables.setBoundVariableForEffect(arr[i], field as any, keepVar);
            changed = true;
            replaced++;
            perVariable[alias.id] = (perVariable[alias.id] || 0) + 1;
          } catch (e) {
            warnings.push(`Node "${getNodeName(node)}", ${prop}[${i}].${field}: ${e}`);
            console.warn(`Failed to replace ${prop}[${i}].${field} on node "${getNodeName(node)}":`, e);
          }
        }
      }
    }
    if (changed) {
      node.effects = arr;
    }
  } else if (prop === LAYOUT_GRID_PROP && hasLayoutGrids(node)) {
    const arr = [...node.layoutGrids];
    let changed = false;
    for (let i = 0; i < arr.length; i++) {
      const grid = arr[i];
      if (!isLayoutGridWithBoundVariables(grid) || !grid.boundVariables) continue;
      
      for (const [field, alias] of Object.entries(grid.boundVariables)) {
        if (isBoundVariableAlias(alias) && mergeIds.has(alias.id)) {
          try {
            arr[i] = figma.variables.setBoundVariableForLayoutGrid(arr[i], field as any, keepVar);
            changed = true;
            replaced++;
            perVariable[alias.id] = (perVariable[alias.id] || 0) + 1;
          } catch (e) {
            warnings.push(`Node "${getNodeName(node)}", ${prop}[${i}].${field}: ${e}`);
            console.warn(`Failed to replace ${prop}[${i}].${field} on node "${getNodeName(node)}":`, e);
          }
        }
      }
    }
    if (changed) {
      node.layoutGrids = arr;
    }
  }

  return replaced;
}

function replaceSimpleBindings(
  node: SceneNode & { setBoundVariable: (field: any, variable: Variable) => void },
  prop: string,
  bindings: VariableAlias[],
  keepVar: Variable,
  mergeIds: Set<string>,
  perVariable: Record<string, number>,
  warnings: string[],
): number {
  let replaced = 0;

  for (let i = 0; i < bindings.length; i++) {
    const binding = bindings[i];
    if (isBoundVariableAlias(binding) && mergeIds.has(binding.id)) {
      try {
        node.setBoundVariable(prop, keepVar);
        replaced++;
        perVariable[binding.id] = (perVariable[binding.id] || 0) + 1;
      } catch (e) {
        warnings.push(`Node "${getNodeName(node)}", ${prop}[${i}]: ${e}`);
        console.warn(`Failed to replace ${prop}[${i}] on node "${getNodeName(node)}":`, e);
      }
    }
  }

  return replaced;
}

function replaceBindings(
  node: SceneNode,
  keepId: string,
  mergeIds: Set<string>,
  perVariable: Record<string, number>,
  warnings: string[],
): number {
  let replaced = 0;
  if (!hasBoundVariables(node)) return replaced;

  const keepVar = safeGetVariable(keepId);
  if (!keepVar) return replaced;

  for (const [prop, binding] of Object.entries(node.boundVariables)) {
    if (Array.isArray(binding)) {
      if (PAINT_PROPS.has(prop) || prop === EFFECT_PROP || prop === LAYOUT_GRID_PROP) {
        replaced += replaceArrayBindings(node, prop, binding as VariableAlias[], keepVar, mergeIds, perVariable, warnings);
      } else if ("setBoundVariable" in node) {
        replaced += replaceSimpleBindings(
          node as SceneNode & { setBoundVariable: (field: any, variable: Variable) => void },
          prop,
          binding as VariableAlias[],
          keepVar,
          mergeIds,
          perVariable,
          warnings
        );
      }
    } else if (isBoundVariableAlias(binding) && mergeIds.has(binding.id)) {
      try {
        if ("setBoundVariable" in node) {
          (node as any).setBoundVariable(prop, keepVar);
          replaced++;
          perVariable[binding.id] = (perVariable[binding.id] || 0) + 1;
        }
      } catch (e) {
        warnings.push(`Node "${getNodeName(node)}", ${prop}: ${e}`);
        console.warn(`Failed to replace ${prop} on node "${getNodeName(node)}":`, e);
      }
    }
  }

  return replaced;
}

export async function executeMerge(
  keepId: string,
  mergeIds: string[],
  onProgress?: ProgressCallback
): Promise<MergeResult> {
  const keepVar = safeGetVariable(keepId);
  if (!keepVar) throw new Error("Keep variable not found");

  for (const id of mergeIds) {
    const v = safeGetVariable(id);
    if (v && v.resolvedType !== keepVar.resolvedType) {
      throw new Error(`Type mismatch: cannot merge ${v.resolvedType} variable "${v.name}" into ${keepVar.resolvedType} variable "${keepVar.name}"`);
    }
  }

  const mergeSet = new Set(mergeIds);
  let replacedCount = 0;
  const replacedPerVariable: Record<string, number> = {};
  const warnings: string[] = [];

  await walkAllNodes((node) => {
    replacedCount += replaceBindings(node, keepId, mergeSet, replacedPerVariable, warnings);
  }, onProgress);

  // Replace variable-to-variable aliases (e.g. Theme/Primary → Zinc/900 becomes Theme/Primary → Blue/900)
  const allVariables = figma.variables.getLocalVariables();
  for (const variable of allVariables) {
    if (mergeSet.has(variable.id)) continue; // skip the variables being merged
    for (const modeId of Object.keys(variable.valuesByMode)) {
      const value = variable.valuesByMode[modeId];
      if (
        typeof value === "object" &&
        value !== null &&
        "type" in value &&
        (value as any).type === "VARIABLE_ALIAS" &&
        mergeSet.has((value as any).id)
      ) {
        try {
          const oldId = (value as any).id;
          variable.setValueForMode(modeId, { type: "VARIABLE_ALIAS", id: keepVar.id });
          replacedCount++;
          replacedPerVariable[oldId] = (replacedPerVariable[oldId] || 0) + 1;
        } catch (e) {
          warnings.push(`Could not update alias in "${variable.name}": ${e}`);
        }
      }
    }
  }

  // Replace bound variables on styles (text styles, paint styles, effect styles, grid styles)
  const allStyles: BaseStyle[] = [
    ...figma.getLocalTextStyles(),
    ...figma.getLocalPaintStyles(),
    ...figma.getLocalEffectStyles(),
    ...figma.getLocalGridStyles(),
  ];
  for (const style of allStyles) {
    const bv = (style as any).boundVariables;
    if (!bv || typeof bv !== "object") continue;
    for (const [field, binding] of Object.entries(bv)) {
      if (isBoundVariableAlias(binding) && mergeSet.has(binding.id)) {
        try {
          (style as any).setBoundVariable(field, keepVar);
          replacedCount++;
          replacedPerVariable[binding.id] = (replacedPerVariable[binding.id] || 0) + 1;
        } catch (e) {
          warnings.push(`Could not update style "${style.name}", field "${field}": ${e}`);
        }
      }
    }
  }

  let deletedCount = 0;
  for (const id of mergeIds) {
    const v = safeGetVariable(id);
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
