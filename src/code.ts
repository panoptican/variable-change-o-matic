import type { MessageToMain, MessageToUI, BatchGroupResult } from "./messages";
import { loadVariables } from "./load-variables";
import { scanFile } from "./scan";
import { executeMerge } from "./replace";

figma.showUI(__html__, { width: 320, height: 480 });

function postToUI(msg: MessageToUI) {
  figma.ui.postMessage(msg);
}

function sendVariables() {
  const collections = loadVariables();
  console.log(`[main] Loaded ${collections.reduce((n, c) => n + c.variables.length, 0)} variables from ${collections.length} collections`);
  postToUI({ type: "variables-loaded", collections });
}

figma.ui.onmessage = (msg: MessageToMain) => {
  if (msg.type === "ping") {
    postToUI({ type: "pong" });
  } else if (msg.type === "refresh-variables") {
    sendVariables();
  } else if (msg.type === "scan-references") {
    try {
      const counts = scanFile();
      const filtered: Record<string, number> = {};
      for (const id of msg.variableIds) {
        filtered[id] = counts.get(id) || 0;
      }
      postToUI({ type: "scan-complete", referenceCounts: filtered });
    } catch (e) {
      postToUI({ type: "error", message: `Scan failed: ${e}` });
    }
  } else if (msg.type === "execute-merge") {
    try {
      const result = executeMerge(msg.keepId, msg.mergeIds);
      postToUI({ type: "replace-complete", ...result });
      sendVariables();
    } catch (e) {
      postToUI({ type: "error", message: `Merge failed: ${e}` });
    }
  } else if (msg.type === "execute-batch") {
    const results: BatchGroupResult[] = [];
    for (let i = 0; i < msg.groups.length; i++) {
      postToUI({ type: "batch-progress", groupIndex: i, totalGroups: msg.groups.length });
      const group = msg.groups[i];
      try {
        const result = executeMerge(group.keepId, group.mergeIds);
        results.push({ keepId: group.keepId, ...result });
      } catch (e) {
        results.push({ keepId: group.keepId, replacedCount: 0, replacedPerVariable: {}, deletedCount: 0, warnings: [], error: `${e}` });
      }
    }
    postToUI({ type: "batch-complete", results });
    sendVariables();
  }
};

sendVariables();
console.log("[main] Plugin started");
