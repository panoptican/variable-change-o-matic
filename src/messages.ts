import type { PluginCollection } from "./types";
import type { ProgressDetail } from "./traverse";

export type MessageToUI =
  | { type: "pong" }
  | { type: "variables-loaded"; collections: PluginCollection[] }
  | { type: "scan-complete"; nodeBindings: Record<string, number>; styleBindings: Record<string, number>; variableAliases: Record<string, number>; unreadable: string[] }
  | { type: "replace-complete"; replacedCount: number; replacedPerVariable: Record<string, number>; deletedCount: number; warnings: string[] }
  | { type: "error"; message: string }
  | { type: "execution-error"; message: string }
  | { type: "scan-canceled" }
  | { type: "progress-update"; operation: "scan" | "replace"; scanned: number; total: number; detail?: ProgressDetail };

export type MessageToMain =
  | { type: "ping" }
  | { type: "refresh-variables" }
  | { type: "scan-references"; variableIds: string[] }
  | { type: "cancel-scan" }
  | { type: "execute-merge"; keepId: string; mergeIds: string[] };
