import type { PluginVariable, PluginCollection, VariableResolvedType } from "../types";

export interface PickerOptions {
  collections: PluginCollection[];
  mode: "single" | "multi";
  typeFilter?: VariableResolvedType;
  onSelect: (variables: PluginVariable[]) => void;
  onClose: () => void;
}

function rgbaToCSS(value: unknown): string {
  if (typeof value === "object" && value !== null && "r" in value) {
    const c = value as { r: number; g: number; b: number; a: number };
    return `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${c.a})`;
  }
  return "#ccc";
}

function typeLabel(t: VariableResolvedType): string {
  return t.charAt(0) + t.slice(1).toLowerCase();
}

export function createPicker(container: HTMLElement, options: PickerOptions): { destroy: () => void } {
  const { collections, mode, typeFilter, onSelect, onClose } = options;
  const selected = new Set<string>();

  // Filter variables by type
  const filtered = collections
    .map((col) => ({
      ...col,
      variables: col.variables.filter((v) => !typeFilter || v.resolvedType === typeFilter),
    }))
    .filter((col) => col.variables.length > 0);

  // Build DOM
  const overlay = document.createElement("div");
  overlay.className = "picker-overlay";

  const panel = document.createElement("div");
  panel.className = "picker-panel";

  // Search input
  const searchInput = document.createElement("input");
  searchInput.type = "text";
  searchInput.placeholder = "Search variables…";
  searchInput.className = "picker-search";
  panel.appendChild(searchInput);

  // List container
  const list = document.createElement("div");
  list.className = "picker-list";
  panel.appendChild(list);

  // Done button (multi-select only)
  let doneBtn: HTMLButtonElement | null = null;
  if (mode === "multi") {
    doneBtn = document.createElement("button");
    doneBtn.className = "picker-done";
    doneBtn.textContent = "Done";
    doneBtn.addEventListener("click", () => {
      const allVars = filtered.flatMap((c) => c.variables);
      onSelect(allVars.filter((v) => selected.has(v.id)));
      destroy();
    });
    panel.appendChild(doneBtn);
  }

  // Empty state
  const emptyEl = document.createElement("div");
  emptyEl.className = "picker-empty";
  emptyEl.textContent = "No variables found";

  function renderList(query: string) {
    list.innerHTML = "";
    const q = query.toLowerCase();
    let totalVisible = 0;

    for (const col of filtered) {
      const matching = col.variables.filter((v) => v.name.toLowerCase().includes(q));
      if (matching.length === 0) continue;

      const header = document.createElement("div");
      header.className = "picker-collection-header";
      header.textContent = col.name;
      list.appendChild(header);

      for (const v of matching) {
        totalVisible++;
        const row = document.createElement("div");
        row.className = "picker-row";
        if (selected.has(v.id)) row.classList.add("selected");

        if (mode === "multi") {
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.checked = selected.has(v.id);
          cb.addEventListener("change", () => {
            if (cb.checked) selected.add(v.id);
            else selected.delete(v.id);
            row.classList.toggle("selected", cb.checked);
          });
          row.appendChild(cb);
        }

        // Type indicator
        if (v.resolvedType === "COLOR" && v.values.length > 0) {
          const swatch = document.createElement("span");
          swatch.className = "picker-swatch";
          swatch.style.backgroundColor = rgbaToCSS(v.values[0].value);
          row.appendChild(swatch);
        } else {
          const badge = document.createElement("span");
          badge.className = "picker-type-badge";
          badge.textContent = typeLabel(v.resolvedType);
          row.appendChild(badge);
        }

        const name = document.createElement("span");
        name.className = "picker-var-name";
        name.textContent = v.name;
        row.appendChild(name);

        if (mode === "single") {
          row.addEventListener("click", () => {
            onSelect([v]);
            destroy();
          });
        }

        list.appendChild(row);
      }
    }

    if (totalVisible === 0) {
      list.appendChild(emptyEl);
    }
  }

  searchInput.addEventListener("input", () => renderList(searchInput.value));

  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) {
      onClose();
      destroy();
    }
  });

  overlay.appendChild(panel);
  container.appendChild(overlay);
  renderList("");
  searchInput.focus();

  function destroy() {
    overlay.remove();
  }

  return { destroy };
}
