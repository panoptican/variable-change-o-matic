import type { MessageToMain, MessageToUI } from "./messages";

figma.showUI(__html__, { width: 320, height: 480 });

function postToUI(msg: MessageToUI) {
  figma.ui.postMessage(msg);
}

figma.ui.onmessage = (msg: MessageToMain) => {
  if (msg.type === "ping") {
    console.log("[main] Received ping from UI, sending pong");
    postToUI({ type: "pong" });
  }
};

console.log("[main] Plugin started");
