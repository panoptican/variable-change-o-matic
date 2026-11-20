import type { MessageToMain, MessageToUI } from "./messages";
import { loadVariables } from "./load-variables";
import type { NodeInspection } from "./scan";
import { previewMerge } from "./preview";
import { CanceledError, type CancelToken } from "./traverse";
import { executeMerge, MergeRefusedError } from "./replace";
import { errorMessage } from "./issues";
import { selectNode } from "./select";
import { createRecord, markSeen, saveCheckpoint, saveRecord, unseenRecord } from "./last-merge";
import { affectsReferences } from "./changes";
import { showUI } from "@create-figma-plugin/utilities";

function postToUI(msg: MessageToUI) {
  figma.ui.postMessage(msg);
}

function sendVariables() {
  const collections = loadVariables();
  console.log(`[main] Loaded ${collections.reduce((n, c) => n + c.variables.length, 0)} variables from ${collections.length} collections`);
  postToUI({ type: "variables-loaded", collections });
}

let operationInProgress = false;
// The running preview, so a Cancel press can stop it at its next yield.
let activeScan: CancelToken | null = null;
// Preview's full walk, reused by Merge while the document is unchanged. Any change,
// including one from another editor or from the merge itself, clears it.
let lastInspection: NodeInspection | null = null;

// B-06: changes arrive in bursts. Once they settle, and never mid-operation, tell the window
// that references may have changed, with a fresh variable list so it can see an Undo bring
// sources back. Changes that can't touch a reference send nothing, and a list goes out at
// most every 1.5 seconds, since reading every variable isn't free in a large file.
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
let lastRefresh = 0;
function scheduleRefresh() {
  if (refreshTimer) return;
  refreshTimer = setTimeout(function flush() {
    if (operationInProgress) {
      refreshTimer = setTimeout(flush, 500);
      return;
    }
    refreshTimer = null;
    lastRefresh = Date.now();
    sendVariables();
    postToUI({ type: "references-changed" });
  }, Math.max(400, lastRefresh + 1500 - Date.now()));
}

// create-figma-plugin calls this default export when the plugin runs.
export default function () {
  // showUI turns on themeColors by default, so --figma-color-* tokens follow light and dark mode.
  showUI({ width: 640, height: 480 });
  figma.on("documentchange", (event) => {
    lastInspection = null;
    if (event.documentChanges.some(affectsReferences)) scheduleRefresh();
  });
  figma.on("stylechange", () => {
    lastInspection = null;
    scheduleRefresh();
  });

  figma.ui.onmessage = async (msg: MessageToMain) => {
    if (operationInProgress && (msg.type === "scan-references" || msg.type === "execute-merge")) return;
    if (msg.type === "cancel-scan") {
      if (activeScan) activeScan.canceled = true;
    } else if (msg.type === "ping") {
      postToUI({ type: "pong" });
    } else if (msg.type === "refresh-variables") {
      sendVariables();
    } else if (msg.type === "scan-references") {
      operationInProgress = true;
      const scan: CancelToken = { canceled: false };
      activeScan = scan;
      try {
        const { report, inspection } = await previewMerge(msg.keepId, msg.sourceIds, (scanned, total, detail) => {
          postToUI({ type: "progress-update", operation: "scan", scanned, total, detail });
        }, scan);
        lastInspection = inspection;
        postToUI({ type: "scan-complete", report });
      } catch (e) {
        if (e instanceof CanceledError) postToUI({ type: "scan-canceled" });
        else postToUI({ type: "scan-failed", message: errorMessage(e) });
      } finally {
        activeScan = null;
        operationInProgress = false;
      }
    } else if (msg.type === "execute-merge") {
      operationInProgress = true;
      try {
        const reuse = lastInspection ?? undefined;
        lastInspection = null;
        // Names now, before the merge deletes the sources.
        const named = (id: string) => ({ id, name: figma.variables.getVariableById(id)?.name ?? id });
        const keep = named(msg.keepId);
        const sources = [...new Set(msg.mergeIds)].map(named);
        let recordId: string | undefined;
        const result = await executeMerge(msg.keepId, msg.mergeIds, (scanned, total, detail) => {
          postToUI({ type: "progress-update", operation: "replace", scanned, total, detail });
        }, reuse, {
          // B-09: a version to go back to, saved after every check and before the first write.
          beforeWrite: () => saveCheckpoint(keep.name, sources.map((s) => s.name)),
          onFinished: (finished) => {
            const record = createRecord(keep, sources, finished);
            saveRecord(record);
            recordId = record.id;
          },
        });
        postToUI({ type: "merge-complete", result, recordId });
      } catch (e) {
        if (e instanceof MergeRefusedError) postToUI({ type: "merge-refused", message: e.message });
        else postToUI({ type: "merge-failed", message: errorMessage(e) });
      } finally {
        operationInProgress = false;
        sendVariables();
      }
    } else if (msg.type === "select-node") {
      await selectNode(msg.nodeId);
    } else if (msg.type === "get-last-merge") {
      const record = await unseenRecord();
      if (record) postToUI({ type: "last-merge", record });
    } else if (msg.type === "result-seen") {
      await markSeen(msg.id);
    }
  };

  sendVariables();
  console.log("[main] Plugin started");
}
