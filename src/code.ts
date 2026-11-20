import type { MessageToMain, MessageToUI } from "./messages";
import { loadVariables } from "./load-variables";
import { scanFile, type NodeInspection } from "./scan";
import { CanceledError, type CancelToken } from "./traverse";
import { executeMerge, MergeRefusedError } from "./replace";
import { errorMessage } from "./issues";
import { selectNode } from "./select";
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

// create-figma-plugin calls this default export when the plugin runs.
export default function () {
  // showUI turns on themeColors by default, so --figma-color-* tokens follow light and dark mode.
  showUI({ width: 640, height: 480 });
  figma.on("documentchange", () => {
    lastInspection = null;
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
        const result = await scanFile((scanned, total, detail) => {
          postToUI({ type: "progress-update", operation: "scan", scanned, total, detail });
        }, scan);
        lastInspection = result.inspection;
        const filteredNodes: Record<string, number> = {};
        const filteredAliases: Record<string, number> = {};
        const filteredStyles: Record<string, number> = {};
        for (const id of msg.variableIds) {
          filteredNodes[id] = result.nodeBindings.get(id) || 0;
          filteredAliases[id] = result.variableAliases.get(id) || 0;
          filteredStyles[id] = result.styleBindings.get(id) || 0;
        }
        postToUI({ type: "scan-complete", nodeBindings: filteredNodes, styleBindings: filteredStyles, variableAliases: filteredAliases, unreadable: result.unreadable });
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
        const result = await executeMerge(msg.keepId, msg.mergeIds, (scanned, total, detail) => {
          postToUI({ type: "progress-update", operation: "replace", scanned, total, detail });
        }, reuse);
        postToUI({ type: "merge-complete", result });
      } catch (e) {
        if (e instanceof MergeRefusedError) postToUI({ type: "merge-refused", message: e.message });
        else postToUI({ type: "merge-failed", message: errorMessage(e) });
      } finally {
        operationInProgress = false;
        sendVariables();
      }
    } else if (msg.type === "select-node") {
      await selectNode(msg.nodeId);
    }
  };

  sendVariables();
  console.log("[main] Plugin started");
}
