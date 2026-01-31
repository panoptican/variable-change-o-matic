import type { PluginCollection, PluginVariable, PluginVariableValue, VariableResolvedType } from "./types";

function serializeValue(value: VariableValue): unknown {
  if (typeof value === "object" && value !== null && "type" in value) {
    // VariableAlias — keep as reference info
    return { alias: true, id: (value as VariableAlias).id };
  }
  // Primitives and RGBA objects pass through
  return value;
}

export function loadVariables(): PluginCollection[] {
  const collections = figma.variables.getLocalVariableCollections();
  const allVariables = figma.variables.getLocalVariables();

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

    const pv: PluginVariable = {
      id: v.id,
      name: v.name,
      resolvedType: v.resolvedType as VariableResolvedType,
      collectionId: col.id,
      collectionName: col.name,
      values,
    };

    col.variables.push(pv);
  }

  return Array.from(collectionMap.values());
}
