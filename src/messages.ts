import type { PluginCollection } from "./types";
import type { ProgressDetail } from "./traverse";
import type { MergeResult } from "./replace";
import type { PreviewReport } from "./preview";

export type MessageToUI =
  | { type: "pong" }
  | { type: "variables-loaded"; collections: PluginCollection[] }
  | { type: "scan-complete"; report: PreviewReport }
  /** Checking references failed; nothing was changed. Shown on the form. */
  | { type: "scan-failed"; message: string }
  | { type: "scan-canceled" }
  | { type: "merge-complete"; result: MergeResult }
  /** The merge was refused before it changed anything. Shown on the form, choices intact. */
  | { type: "merge-refused"; message: string }
  /** The merge threw after it may have changed the file. Shown on the result screen. */
  | { type: "merge-failed"; message: string }
  | { type: "progress-update"; operation: "scan" | "replace"; scanned: number; total: number; detail?: ProgressDetail };

export type MessageToMain =
  | { type: "ping" }
  | { type: "refresh-variables" }
  | { type: "scan-references"; keepId: string; sourceIds: string[] }
  | { type: "cancel-scan" }
  | { type: "execute-merge"; keepId: string; mergeIds: string[] }
  /** Select and zoom to a layer named in a warning. */
  | { type: "select-node"; nodeId: string };
