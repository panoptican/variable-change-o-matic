import type { MessageToMain, MessageToUI } from "./messages";
import type { PluginVariable, PluginCollection } from "./types";
import { createPicker } from "./ui/picker";

let collections: PluginCollection[] = [];
let keepVar: PluginVariable | null = null;
let mergeVars: PluginVariable[] = [];
let previewCounts: Record<string, number> | null = null;
let resultInfo: { replacedCount: number; deletedCount: number } | null = null;
let isLoading = false;

function postToMain(msg: MessageToMain) {
  parent.postMessage({ pluginMessage: msg }, "*");
}

function render() {
  const app = document.getElementById("app")!;
  app.innerHTML = "";
  if (isLoading) app.classList.add("loading");
  else app.classList.remove("loading");

  if (resultInfo) {
    renderResults(app);
    return;
  }

  const form = document.createElement("div");
  form.className = "merge-form";

  // Keep variable section
  const keepSection = document.createElement("div");
  keepSection.className = "merge-section";
  const keepLabel = document.createElement("div");
  keepLabel.className = "merge-label";
  keepLabel.textContent = "Keep this variable";
  keepSection.appendChild(keepLabel);

  if (keepVar) {
    const sel = document.createElement("div");
    sel.className = "merge-selected";
    sel.innerHTML = `<div class="var-info"><span class="var-name">${keepVar.name}</span><span class="var-collection">${keepVar.collectionName}</span></div>`;
    const clearBtn = document.createElement("button");
    clearBtn.className = "clear-btn";
    clearBtn.textContent = "×";
    clearBtn.addEventListener("click", () => { keepVar = null; mergeVars = []; previewCounts = null; render(); });
    sel.appendChild(clearBtn);
    keepSection.appendChild(sel);
  } else {
    const btn = document.createElement("button");
    btn.className = "merge-select-btn";
    btn.textContent = "Select a variable to keep…";
    btn.addEventListener("click", () => {
      createPicker(document.body, {
        collections,
        mode: "single",
        onSelect: (vars) => { keepVar = vars[0]; mergeVars = []; previewCounts = null; render(); },
        onClose: () => {},
      });
    });
    keepSection.appendChild(btn);
  }
  form.appendChild(keepSection);

  // Merge variables section
  if (keepVar) {
    const mergeSection = document.createElement("div");
    mergeSection.className = "merge-section";
    const mergeLabel = document.createElement("div");
    mergeLabel.className = "merge-label";
    mergeLabel.textContent = "Merge these into it";
    mergeSection.appendChild(mergeLabel);

    if (mergeVars.length > 0) {
      const chips = document.createElement("div");
      chips.className = "merge-chips";
      for (const v of mergeVars) {
        const chip = document.createElement("span");
        chip.className = "merge-chip";
        chip.textContent = v.name;
        const removeBtn = document.createElement("button");
        removeBtn.className = "remove-chip";
        removeBtn.textContent = "×";
        removeBtn.addEventListener("click", () => { mergeVars = mergeVars.filter((mv) => mv.id !== v.id); previewCounts = null; render(); });
        chip.appendChild(removeBtn);
        chips.appendChild(chip);
      }
      mergeSection.appendChild(chips);
    }

    const addBtn = document.createElement("button");
    addBtn.className = "merge-select-btn";
    addBtn.textContent = mergeVars.length ? "+ Add more…" : "Select variables to merge…";
    addBtn.addEventListener("click", () => {
      const excludeIds = new Set([keepVar!.id, ...mergeVars.map((v) => v.id)]);
      const filteredCollections = collections.map((c) => ({
        ...c,
        variables: c.variables.filter((v) => !excludeIds.has(v.id)),
      }));
      createPicker(document.body, {
        collections: filteredCollections,
        mode: "multi",
        typeFilter: keepVar!.resolvedType,
        onSelect: (vars) => { mergeVars = [...mergeVars, ...vars]; previewCounts = null; render(); },
        onClose: () => {},
      });
    });
    mergeSection.appendChild(addBtn);
    form.appendChild(mergeSection);
  }

  // Preview area
  if (previewCounts && mergeVars.length > 0) {
    const preview = document.createElement("div");
    preview.className = "merge-preview";
    let total = 0;
    for (const v of mergeVars) {
      const count = previewCounts[v.id] || 0;
      total += count;
      const row = document.createElement("div");
      row.className = "merge-preview-row";
      row.innerHTML = `<span>${v.name}</span><span>${count} reference${count !== 1 ? "s" : ""}</span>`;
      preview.appendChild(row);
    }
    const totalRow = document.createElement("div");
    totalRow.className = "merge-preview-row merge-preview-total";
    totalRow.innerHTML = `<span>Total</span><span>${total} reference${total !== 1 ? "s" : ""}</span>`;
    preview.appendChild(totalRow);
    form.appendChild(preview);
  }

  // Action buttons
  if (keepVar && mergeVars.length > 0) {
    const actions = document.createElement("div");
    actions.className = "merge-actions";

    const previewBtn = document.createElement("button");
    previewBtn.className = "btn-preview";
    previewBtn.textContent = "Preview";
    previewBtn.addEventListener("click", () => {
      isLoading = true;
      render();
      postToMain({ type: "scan-references", variableIds: mergeVars.map((v) => v.id) });
    });
    actions.appendChild(previewBtn);

    const mergeBtn = document.createElement("button");
    mergeBtn.className = "btn-merge";
    mergeBtn.textContent = "Merge";
    mergeBtn.disabled = !previewCounts;
    mergeBtn.addEventListener("click", () => {
      if (!previewCounts || !keepVar) return;
      isLoading = true;
      render();
      postToMain({ type: "execute-merge", keepId: keepVar.id, mergeIds: mergeVars.map((v) => v.id) });
    });
    actions.appendChild(mergeBtn);

    form.appendChild(actions);
  }

  app.appendChild(form);
}

function renderResults(app: HTMLElement) {
  const div = document.createElement("div");
  div.className = "merge-results";
  const h = document.createElement("h3");
  h.textContent = "Merge Complete";
  div.appendChild(h);
  const p1 = document.createElement("p");
  p1.textContent = `Replaced ${resultInfo!.replacedCount} reference${resultInfo!.replacedCount !== 1 ? "s" : ""}.`;
  div.appendChild(p1);
  const p2 = document.createElement("p");
  p2.textContent = `Deleted ${resultInfo!.deletedCount} variable${resultInfo!.deletedCount !== 1 ? "s" : ""}.`;
  div.appendChild(p2);
  const resetBtn = document.createElement("button");
  resetBtn.className = "btn-reset";
  resetBtn.textContent = "Start new merge";
  resetBtn.addEventListener("click", () => {
    keepVar = null;
    mergeVars = [];
    previewCounts = null;
    resultInfo = null;
    render();
    postToMain({ type: "refresh-variables" });
  });
  div.appendChild(resetBtn);
  app.appendChild(div);
}

window.onmessage = (event: MessageEvent) => {
  const msg = event.data.pluginMessage as MessageToUI;
  if (!msg) return;

  if (msg.type === "variables-loaded") {
    collections = msg.collections;
    render();
  } else if (msg.type === "scan-complete") {
    previewCounts = msg.referenceCounts;
    isLoading = false;
    render();
  } else if (msg.type === "replace-complete") {
    resultInfo = { replacedCount: msg.replacedCount, deletedCount: msg.deletedCount };
    isLoading = false;
    render();
  } else if (msg.type === "error") {
    isLoading = false;
    alert(msg.message);
    render();
  }
};

postToMain({ type: "ping" });
