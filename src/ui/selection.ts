import type { PluginCollection, PluginVariable } from "../types";

/** Only the ID and name are needed, so a saved record's choices can be restored too. */
type Named = Pick<PluginVariable, "id" | "name">;

export interface Selection {
  keep: Named | null;
  sources: Named[];
}

/**
 * Match the chosen variables against a fresh variable list: pick up renamed or changed
 * values, and drop any that are gone. `dropped` names them so the window can say so.
 * If the keep variable is gone, the sources go too, since they were chosen for it.
 */
export function reconcileSelection(selection: Selection, collections: PluginCollection[]): { keep: PluginVariable | null; sources: PluginVariable[]; dropped: string[] } {
  const byId = new Map<string, PluginVariable>();
  for (const collection of collections) for (const variable of collection.variables) byId.set(variable.id, variable);
  const dropped: string[] = [];
  let keep: PluginVariable | null = null;
  if (selection.keep) {
    keep = byId.get(selection.keep.id) ?? null;
    if (!keep) dropped.push(selection.keep.name);
  }
  const sources: PluginVariable[] = [];
  for (const source of selection.sources) {
    const fresh = byId.get(source.id);
    if (!fresh) dropped.push(source.name);
    // A source is only kept when the keep it was chosen for is still there with the same type.
    else if (keep && fresh.resolvedType === keep.resolvedType) sources.push(fresh);
  }
  return { keep, sources, dropped };
}
