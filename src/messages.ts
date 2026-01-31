import type { PluginCollection } from "./types";

export type MessageToUI =
  | { type: "pong" }
  | { type: "variables-loaded"; collections: PluginCollection[] }
  | { type: "scan-complete"; referenceCounts: Record<string, number> }
  | { type: "replace-complete"; replacedCount: number; deletedCount: number }
  | { type: "error"; message: string };

export type MessageToMain =
  | { type: "ping" }
  | { type: "refresh-variables" }
  | { type: "scan-references"; variableIds: string[] }
  | { type: "execute-merge"; keepId: string; mergeIds: string[] };
