import type { PluginCollection } from "./types";

export type MessageToUI =
  | { type: "pong" }
  | { type: "variables-loaded"; collections: PluginCollection[] };

export type MessageToMain =
  | { type: "ping" }
  | { type: "refresh-variables" };
