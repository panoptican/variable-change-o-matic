import type { MessageToMain, MessageToUI } from "./messages";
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

function validateVariablesExist(keepId: string, mergeIds: string[]): { valid: true } | { valid: false; message: string } {
  const keepVar = figma.variables.getVariableById(keepId);
  if (!keepVar) {
    return { valid: false, message: "Keep variable no longer exists. It may have been deleted." };
  }

  const missingMergeVars: string[] = [];
  const typeMismatchVars: string[] = [];

  for (const id of mergeIds) {
    const mergeVar = figma.variables.getVariableById(id);
    if (!mergeVar) {
      missingMergeVars.push(id);
    } else if (mergeVar.resolvedType !== keepVar.resolvedType) {
      typeMismatchVars.push(`"${mergeVar.name}" (${mergeVar.resolvedType})`);
    }
  }

  if (missingMergeVars.length > 0) {
    return { 
      valid: false, 
      message: `${missingMergeVars.length} merge variable(s) no longer exist. They may have been deleted.` 
    };
  }

  if (typeMismatchVars.length > 0) {
    return { 
      valid: false, 
      message: `Type mismatch: cannot merge ${typeMismatchVars.join(", ")} into ${keepVar.resolvedType} variable "${keepVar.name}"` 
    };
  }

  return { valid: true };
}

figma.ui.onmessage = async (msg: MessageToMain) => {
  if (msg.type === "ping") {
    postToUI({ type: "pong" });
  } else if (msg.type === "refresh-variables") {
    sendVariables();
  } else if (msg.type === "scan-references") {
    try {
      const result = await scanFile((scanned, total) => {
        postToUI({ type: "progress-update", operation: "scan", scanned, total });
      });
      const filteredNodes: Record<string, number> = {};
      const filteredAliases: Record<string, number> = {};
      for (const id of msg.variableIds) {
        filteredNodes[id] = result.nodeBindings.get(id) || 0;
        filteredAliases[id] = result.variableAliases.get(id) || 0;
      }
      postToUI({ type: "scan-complete", nodeBindings: filteredNodes, variableAliases: filteredAliases });
    } catch (e) {
      postToUI({ type: "error", message: `Scan failed: ${e}` });
    }
  } else if (msg.type === "execute-merge") {
    const validation = validateVariablesExist(msg.keepId, msg.mergeIds);
    if (!validation.valid) {
      postToUI({ type: "execution-error", message: validation.message });
      return;
    }

    try {
      const result = await executeMerge(msg.keepId, msg.mergeIds, (scanned, total) => {
        postToUI({ type: "progress-update", operation: "replace", scanned, total });
      });
      postToUI({ type: "replace-complete", ...result });
      sendVariables();
    } catch (e) {
      postToUI({ type: "error", message: `Merge failed: ${e}` });
    }
  }
};

sendVariables();
console.log("[main] Plugin started");
