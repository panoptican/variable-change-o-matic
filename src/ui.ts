import type { MessageToMain, MessageToUI } from "./messages";
import type { PluginCollection } from "./types";

let collections: PluginCollection[] = [];

function postToMain(msg: MessageToMain) {
  parent.postMessage({ pluginMessage: msg }, "*");
}

export function getCollections(): PluginCollection[] {
  return collections;
}

export function refreshVariables() {
  postToMain({ type: "refresh-variables" });
}

window.onmessage = (event: MessageEvent) => {
  const msg = event.data.pluginMessage as MessageToUI;
  if (!msg) return;

  if (msg.type === "pong") {
    console.log("[ui] Received pong from main thread");
  } else if (msg.type === "variables-loaded") {
    collections = msg.collections;
    const total = collections.reduce((n, c) => n + c.variables.length, 0);
    console.log(`[ui] Received ${total} variables from ${collections.length} collections`);
  }
};

// Send ping on load to verify message passing
console.log("[ui] UI loaded, sending ping");
postToMain({ type: "ping" });
