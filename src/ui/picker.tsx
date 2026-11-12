import { h } from "preact";
import { useMemo, useState } from "preact/hooks";
import { Button, Modal, Muted, SearchTextbox, SelectableItem, Text } from "@create-figma-plugin/ui";
import type { PluginCollection, PluginVariable, VariableResolvedType } from "../types";
import styles from "./styles.css";

export interface PickerProps {
  collections: PluginCollection[];
  mode: "single" | "multi";
  typeFilter?: VariableResolvedType;
  onSelect: (variables: PluginVariable[]) => void;
  onClose: () => void;
}

function typeLabel(t: VariableResolvedType): string {
  return t.charAt(0) + t.slice(1).toLowerCase();
}

function isVariableAlias(value: unknown): boolean {
  return typeof value === "object" && value !== null && "alias" in value && (value as { alias?: unknown }).alias === true;
}

function displayValue(v: PluginVariable): string | null {
  const first = v.values.length > 0 ? v.values[0].value : null;
  if (first && isVariableAlias(first)) return "→ alias";
  if (!v.resolvedValue) return null;
  if (v.resolvedType === "COLOR" && v.colorHex) return v.colorHex;
  if (v.resolvedType === "FLOAT") {
    const n = parseFloat(v.resolvedValue);
    return Number.isInteger(n) ? n.toString() : n.toFixed(2);
  }
  if (v.resolvedType === "STRING") return `“${v.resolvedValue}”`;
  return v.resolvedValue;
}

export function Picker({ collections, mode, typeFilter, onSelect, onClose }: PickerProps) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const filtered = useMemo(
    () =>
      collections
        .map((col) => ({ ...col, variables: col.variables.filter((v) => !typeFilter || v.resolvedType === typeFilter) }))
        .filter((col) => col.variables.length > 0),
    [collections, typeFilter]
  );

  const q = query.toLowerCase();
  const visible = filtered
    .map((col) => ({ ...col, variables: col.variables.filter((v) => v.name.toLowerCase().includes(q)) }))
    .filter((col) => col.variables.length > 0);

  function toggle(id: string, on: boolean) {
    const next = new Set(selected);
    if (on) next.add(id);
    else next.delete(id);
    setSelected(next);
  }

  function done() {
    onSelect(filtered.flatMap((c) => c.variables).filter((v) => selected.has(v.id)));
  }

  return (
    <Modal open onOverlayClick={onClose} onEscapeKeyDown={onClose}>
      <div class={styles.picker}>
        {/* Modal focuses the first focusable element, so search gets focus on open. */}
        <div class={styles.pickerSearch}>
          <SearchTextbox value={query} onValueInput={setQuery} placeholder="Search variables…" />
        </div>
        <div class={styles.pickerList}>
          {visible.length === 0 ? (
            <div class={styles.pickerEmpty}>
              <Text align="center">
                <Muted>No variables found</Muted>
              </Text>
            </div>
          ) : (
            visible.map((col) => (
              <div key={col.id}>
                <div class={styles.pickerHeader}>
                  <Text>
                    <Muted>{col.name}</Muted>
                  </Text>
                </div>
                {col.variables.map((v) => {
                  const value = displayValue(v);
                  return (
                    <SelectableItem
                      key={v.id}
                      value={selected.has(v.id)}
                      onValueChange={(on) => (mode === "single" ? onSelect([v]) : toggle(v.id, on))}
                    >
                      <span class={styles.pickerRow} title={v.name}>
                        {v.resolvedType === "COLOR" && v.colorHex ? (
                          <span class={styles.swatch} style={{ backgroundColor: v.colorHex }} />
                        ) : (
                          <span class={styles.typeBadge}>{typeLabel(v.resolvedType)}</span>
                        )}
                        <span class={styles.pickerName}>{v.name}</span>
                        {value && <span class={styles.pickerValue}>{value}</span>}
                      </span>
                    </SelectableItem>
                  );
                })}
              </div>
            ))
          )}
        </div>
        {mode === "multi" && (
          <div class={styles.pickerFooter}>
            <Button fullWidth onClick={done}>
              Done
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
