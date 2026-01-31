import type { MessageToMain, MessageToUI } from "./messages";
import { loadVariables } from "./load-variables";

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
    console.log("[main] Received ping from UI, sending pong");
    postToUI({ type: "pong" });
  } else if (msg.type === "refresh-variables") {
    sendVariables();
  }
};

// Send variables on startup
sendVariables();
console.log("[main] Plugin started");
