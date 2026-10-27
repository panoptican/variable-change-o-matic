import type { PluginCollection } from "./types";

export type MessageToUI =
  | { type: "pong" }
  | { type: "variables-loaded"; collections: PluginCollection[] }
  | { type: "scan-complete"; nodeBindings: Record<string, number>; styleBindings: Record<string, number>; variableAliases: Record<string, number> }
  | { type: "replace-complete"; replacedCount: number; replacedPerVariable: Record<string, number>; deletedCount: number; warnings: string[] }
  | { type: "error"; message: string }
  | { type: "execution-error"; message: string }
  | { type: "progress-update"; operation: string; scanned: number; total: number };

export type MessageToMain =
  | { type: "ping" }
  | { type: "refresh-variables" }
  | { type: "scan-references"; variableIds: string[] }
  | { type: "execute-merge"; keepId: string; mergeIds: string[] };
