export type VariableResolvedType = "COLOR" | "FLOAT" | "STRING" | "BOOLEAN";

export interface PluginVariableValue {
  modeId: string;
  modeName: string;
  value: unknown;
}

export interface PluginVariable {
  id: string;
  name: string;
  resolvedType: VariableResolvedType;
  collectionId: string;
  collectionName: string;
  values: PluginVariableValue[];
  resolvedValue: string | null;
  colorHex: string | null;
}

export interface PluginCollection {
  id: string;
  name: string;
  modes: { modeId: string; name: string }[];
  variables: PluginVariable[];
}
