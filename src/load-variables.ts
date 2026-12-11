import type { PluginCollection, PluginVariable, PluginVariableValue, VariableResolvedType } from "./types";

function serializeValue(value: VariableValue): unknown {
  if (typeof value === "object" && value !== null && "type" in value) {
    return { alias: true, id: (value as VariableAlias).id };
  }
  return value;
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => {
    const hex = Math.round(n * 255).toString(16);
    return hex.length === 1 ? "0" + hex : hex;
  };
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function computeResolvedValue(value: unknown): { resolvedValue: string | null; colorHex: string | null } {
  if (typeof value === "object" && value !== null && "alias" in value) {
    return { resolvedValue: null, colorHex: null };
  }
  
  if (typeof value === "object" && value !== null && "r" in value && "g" in value && "b" in value) {
    const rgb = value as RGBA;
    const hex = rgbToHex(rgb.r, rgb.g, rgb.b);
    return { resolvedValue: hex, colorHex: hex };
  }
  
  if (typeof value === "number") {
    return { resolvedValue: value.toString(), colorHex: null };
  }
  
  if (typeof value === "string") {
    return { resolvedValue: value, colorHex: null };
  }
  
  if (typeof value === "boolean") {
    return { resolvedValue: value.toString(), colorHex: null };
  }
  
  return { resolvedValue: null, colorHex: null };
}

export async function loadVariables(): Promise<PluginCollection[]> {
  const [collections, allVariables] = await Promise.all([
    figma.variables.getLocalVariableCollectionsAsync(),
    figma.variables.getLocalVariablesAsync(),
  ]);

  const collectionMap = new Map<string, PluginCollection>();

  for (const col of collections) {
    collectionMap.set(col.id, {
      id: col.id,
      name: col.name,
      modes: col.modes.map((m) => ({ modeId: m.modeId, name: m.name })),
      variables: [],
    });
  }

  for (const v of allVariables) {
    const col = collectionMap.get(v.variableCollectionId);
    if (!col) continue;

    const values: PluginVariableValue[] = col.modes.map((mode) => ({
      modeId: mode.modeId,
      modeName: mode.name,
      value: serializeValue(v.valuesByMode[mode.modeId]),
    }));

    const firstModeValue = col.modes.length > 0 ? v.valuesByMode[col.modes[0].modeId] : undefined;
    const { resolvedValue, colorHex } = firstModeValue ? computeResolvedValue(firstModeValue) : { resolvedValue: null, colorHex: null };

    const pv: PluginVariable = {
      id: v.id,
      name: v.name,
      resolvedType: v.resolvedType as VariableResolvedType,
      collectionId: col.id,
      collectionName: col.name,
      values,
      resolvedValue,
      colorHex,
    };

    col.variables.push(pv);
  }

  return Array.from(collectionMap.values());
}
