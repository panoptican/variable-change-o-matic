import type { PluginVariable } from "../types";

/** `color/brand/primary` reads leaf first: `primary`, in the group `color/brand`. */
export function splitName(name: string): { group: string; leaf: string } {
  const at = name.lastIndexOf("/");
  return at < 0 ? { group: "", leaf: name } : { group: name.slice(0, at), leaf: name.slice(at + 1) };
}

function isAlias(value: unknown): boolean {
  return typeof value === "object" && value !== null && "alias" in value && (value as { alias?: unknown }).alias === true;
}

/** The first mode's value as Figma would show it, or null when there is nothing to show. */
export function displayValue(v: PluginVariable): string | null {
  const first = v.values.length > 0 ? v.values[0].value : null;
  if (first && isAlias(first)) return "→ alias";
  if (!v.resolvedValue) return null;
  if (v.resolvedType === "COLOR" && v.colorHex) return v.colorHex;
  if (v.resolvedType === "FLOAT") {
    const n = parseFloat(v.resolvedValue);
    return Number.isInteger(n) ? n.toString() : n.toFixed(2);
  }
  if (v.resolvedType === "STRING") return `“${v.resolvedValue}”`;
  return v.resolvedValue;
}

/** "a", "a and b", "a, b and 3 more": names in a sentence without running long. */
export function nameList(names: string[], most = 2): string {
  if (names.length <= 1) return names.join("");
  if (names.length <= most) return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${names.slice(0, most).join(", ")} and ${names.length - most} more`;
}
