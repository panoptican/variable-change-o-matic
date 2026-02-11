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

function isVariableAlias(value: unknown): boolean {
  return typeof value === "object" && value !== null && "alias" in value && (value as any).alias === true;
}

export function createPicker(container: HTMLElement, options: PickerOptions): { destroy: () => void } {
  const { collections, mode, typeFilter, onSelect, onClose } = options;
  const selected = new Set<string>();

  const filtered = collections
    .map((col) => ({
      ...col,
      variables: col.variables.filter((v) => !typeFilter || v.resolvedType === typeFilter),
    }))
    .filter((col) => col.variables.length > 0);

  const overlay = document.createElement("div");
  overlay.className = "picker-overlay";

  const panel = document.createElement("div");
  panel.className = "picker-panel";

  const searchInput = document.createElement("input");
  searchInput.type = "text";
  searchInput.placeholder = "Search variables…";
  searchInput.className = "picker-search";
  panel.appendChild(searchInput);

  const list = document.createElement("div");
  list.className = "picker-list";
  panel.appendChild(list);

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

        if (v.resolvedType === "COLOR" && v.colorHex) {
          const swatch = document.createElement("span");
          swatch.className = "picker-swatch";
          swatch.style.backgroundColor = v.colorHex;
          row.appendChild(swatch);
        } else {
          const badge = document.createElement("span");
          badge.className = "picker-type-badge";
          badge.textContent = typeLabel(v.resolvedType);
          row.appendChild(badge);
        }

        const nameContainer = document.createElement("div");
        nameContainer.className = "picker-var-name-container";

        const name = document.createElement("span");
        name.className = "picker-var-name";
        name.textContent = v.name;
        nameContainer.appendChild(name);

        const firstValue = v.values.length > 0 ? v.values[0].value : null;
        const isAlias = firstValue && isVariableAlias(firstValue);

        if (isAlias) {
          const aliasIndicator = document.createElement("span");
          aliasIndicator.className = "picker-var-alias";
          aliasIndicator.textContent = "→ alias";
          nameContainer.appendChild(aliasIndicator);
        } else if (v.resolvedValue) {
          const valueEl = document.createElement("span");
          valueEl.className = "picker-var-value";
          
          if (v.resolvedType === "COLOR" && v.colorHex) {
            valueEl.textContent = v.colorHex;
          } else if (v.resolvedType === "FLOAT") {
            const numValue = parseFloat(v.resolvedValue);
            valueEl.textContent = Number.isInteger(numValue) ? numValue.toString() : numValue.toFixed(2);
          } else if (v.resolvedType === "STRING") {
            valueEl.textContent = `"${v.resolvedValue}"`;
          } else if (v.resolvedType === "BOOLEAN") {
            valueEl.textContent = v.resolvedValue;
          } else {
            valueEl.textContent = v.resolvedValue;
          }
          
          nameContainer.appendChild(valueEl);
        }

        row.appendChild(nameContainer);

        if (mode === "single") {
          row.addEventListener("click", () => {
            onSelect([v]);
            destroy();
          });
        } else {
          row.addEventListener("click", (e) => {
            if ((e.target as HTMLElement).tagName === "INPUT") return;
            const cb = row.querySelector("input[type=checkbox]") as HTMLInputElement;
            if (cb) {
              cb.checked = !cb.checked;
              if (cb.checked) selected.add(v.id);
              else selected.delete(v.id);
              row.classList.toggle("selected", cb.checked);
            }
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
