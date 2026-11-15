import type { MessageToMain, MessageToUI } from "./messages";
import { loadVariables } from "./load-variables";
import { scanFile } from "./scan";
import { executeMerge } from "./replace";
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

// create-figma-plugin calls this default export when the plugin runs.
export default function () {
  // showUI turns on themeColors by default, so --figma-color-* tokens follow light and dark mode.
  showUI({ width: 640, height: 480 });

  figma.ui.onmessage = async (msg: MessageToMain) => {
    if (operationInProgress && (msg.type === "scan-references" || msg.type === "execute-merge")) return;
    if (msg.type === "ping") {
      postToUI({ type: "pong" });
    } else if (msg.type === "refresh-variables") {
      sendVariables();
    } else if (msg.type === "scan-references") {
      operationInProgress = true;
      try {
        const result = await scanFile((scanned, total) => {
          postToUI({ type: "progress-update", operation: "scan", scanned, total });
        });
        const filteredNodes: Record<string, number> = {};
        const filteredAliases: Record<string, number> = {};
        const filteredStyles: Record<string, number> = {};
        for (const id of msg.variableIds) {
          filteredNodes[id] = result.nodeBindings.get(id) || 0;
          filteredAliases[id] = result.variableAliases.get(id) || 0;
          filteredStyles[id] = result.styleBindings.get(id) || 0;
        }
        postToUI({ type: "scan-complete", nodeBindings: filteredNodes, styleBindings: filteredStyles, variableAliases: filteredAliases });
      } catch (e) {
        postToUI({ type: "error", message: `Scan failed: ${e}` });
      } finally {
        operationInProgress = false;
      }
    } else if (msg.type === "execute-merge") {
      operationInProgress = true;
      try {
        const result = await executeMerge(msg.keepId, msg.mergeIds, (scanned, total) => {
          postToUI({ type: "progress-update", operation: "replace", scanned, total });
        });
        postToUI({ type: "replace-complete", ...result });
        sendVariables();
      } catch (e) {
        postToUI({ type: "execution-error", message: `Merge failed: ${e}` });
      } finally {
        operationInProgress = false;
      }
    }
  };

  sendVariables();
  console.log("[main] Plugin started");
}
