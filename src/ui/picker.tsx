import { h } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import {
  Bold,
  Button,
  IconBoolean16,
  IconButton,
  IconNavigateForward16,
  IconNumber16,
  IconString16,
  Muted,
  SearchTextbox,
  SelectableItem,
  Text,
} from "@create-figma-plugin/ui";
import type { PluginCollection, PluginVariable, VariableResolvedType } from "../types";
import { displayValue } from "./names";
import styles from "./styles.css";

export interface PickerProps {
  collections: PluginCollection[];
  mode: "single" | "multi";
  /** Set for the merge picker, where every row is the keep variable's type. */
  typeFilter?: VariableResolvedType;
  title: string;
  onSelect: (variables: PluginVariable[]) => void;
  onClose: () => void;
}

const TYPE_ICONS = { FLOAT: IconNumber16, STRING: IconString16, BOOLEAN: IconBoolean16 };

/**
 * The variable picker fills the plugin window, like a panel Figma slides in: back and a
 * title at the top, search under them, and for several variables an Add button at the foot.
 * Escape goes back. Rows take Tab and the arrow keys; focus returns to the opener on close.
 */
export function Picker({ collections, mode, typeFilter, title, onSelect, onClose }: PickerProps) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  // The opener is read while rendering, before the form behind turns inert and loses focus.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  useEffect(() => {
    search.current?.focus();
    // Back to the opener once the form is no longer inert, after this view is gone.
    return () => void setTimeout(() => opener?.isConnected && opener.focus());
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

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

  function add() {
    onSelect(filtered.flatMap((c) => c.variables).filter((v) => selected.has(v.id)));
  }

  /** Up and down move between rows; down from the search field enters the list. */
  function moveFocus(event: KeyboardEvent) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const rows = Array.from(list.current?.querySelectorAll<HTMLElement>("[data-row]") ?? []);
    if (!rows.length) return;
    const at = rows.findIndex((row) => row === document.activeElement || row.contains(document.activeElement));
    const next = event.key === "ArrowDown" ? Math.min(at + 1, rows.length - 1) : at - 1;
    event.preventDefault();
    if (next < 0) search.current?.focus();
    else (rows[next].matches("input, button") ? rows[next] : rows[next].querySelector<HTMLElement>("input, button") ?? rows[next]).focus();
  }

  const count = selected.size;
  return (
    <div class={styles.pickerView} role="dialog" aria-modal="true" aria-label={title} onKeyDown={moveFocus}>
      <div class={styles.pickerTop}>
        <IconButton onClick={onClose} aria-label="Back" title="Back">
          <span class={styles.flip}>
            <IconNavigateForward16 />
          </span>
        </IconButton>
        <Text>
          <Bold>{title}</Bold>
        </Text>
      </div>
      <div class={styles.pickerSearch}>
        <SearchTextbox ref={search} value={query} onValueInput={setQuery} placeholder="Search variables…" />
      </div>
      <div class={styles.pickerList} ref={list}>
        {visible.length === 0 ? (
          <div class={styles.pickerEmpty}>
            <Text>
              <Muted>{query ? `No variables match “${query}”.` : "No variables to choose from."}</Muted>
            </Text>
          </div>
        ) : (
          visible.map((col) => (
            <section key={col.id} aria-label={col.name}>
              <div class={styles.pickerHeader}>
                <Text>
                  <Muted>{col.name}</Muted>
                </Text>
              </div>
              {col.variables.map((v) => {
                const row = <PickerRow variable={v} showType={!typeFilter} />;
                return mode === "single" ? (
                  <button key={v.id} data-row class={styles.pickerRowButton} title={v.name} onClick={() => onSelect([v])}>
                    {row}
                  </button>
                ) : (
                  <div key={v.id} data-row title={v.name}>
                    <SelectableItem value={selected.has(v.id)} onValueChange={(on) => toggle(v.id, on)}>
                      {row}
                    </SelectableItem>
                  </div>
                );
              })}
            </section>
          ))
        )}
      </div>
      {mode === "multi" && (
        <div class={styles.pickerFooter}>
          <Button fullWidth disabled={count === 0} onClick={add}>
            {count ? `Add ${count.toLocaleString()}` : "Add"}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Swatch or type icon, name, and the value in a trailing muted column. */
function PickerRow({ variable: v, showType }: { variable: PluginVariable; showType: boolean }) {
  const value = displayValue(v);
  const Icon = v.resolvedType === "COLOR" ? null : TYPE_ICONS[v.resolvedType];
  return (
    <span class={styles.pickerRow}>
      {v.resolvedType === "COLOR" && v.colorHex ? (
        <span class={styles.swatch} style={{ backgroundColor: v.colorHex }} />
      ) : (
        showType &&
        Icon && (
          <span class={styles.typeIcon}>
            <Icon />
          </span>
        )
      )}
      <span class={styles.pickerName}>{v.name}</span>
      {value && <span class={styles.pickerValue}>{value}</span>}
    </span>
  );
}
