import type { MessageToMain, MessageToUI } from "./messages";

function postToMain(msg: MessageToMain) {
  parent.postMessage({ pluginMessage: msg }, "*");
}

window.onmessage = (event: MessageEvent) => {
  const msg = event.data.pluginMessage as MessageToUI;
  if (!msg) return;

  if (msg.type === "pong") {
    console.log("[ui] Received pong from main thread");
  }
};

// Send ping on load to verify message passing
console.log("[ui] UI loaded, sending ping");
postToMain({ type: "ping" });
