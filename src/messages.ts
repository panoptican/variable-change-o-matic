import type { PluginCollection } from "./types";

export interface MergeGroup {
  keepId: string;
  mergeIds: string[];
}

export interface BatchGroupResult {
  keepId: string;
  replacedCount: number;
  replacedPerVariable: Record<string, number>;
  deletedCount: number;
  warnings: string[];
  error?: string;
}

export type MessageToUI =
  | { type: "pong" }
  | { type: "variables-loaded"; collections: PluginCollection[] }
  | { type: "scan-complete"; referenceCounts: Record<string, number> }
  | { type: "replace-complete"; replacedCount: number; replacedPerVariable: Record<string, number>; deletedCount: number; warnings: string[] }
  | { type: "batch-progress"; groupIndex: number; totalGroups: number }
  | { type: "batch-complete"; results: BatchGroupResult[] }
  | { type: "error"; message: string };

export type MessageToMain =
  | { type: "ping" }
  | { type: "refresh-variables" }
  | { type: "scan-references"; variableIds: string[] }
  | { type: "execute-merge"; keepId: string; mergeIds: string[] }
  | { type: "execute-batch"; groups: MergeGroup[] };
