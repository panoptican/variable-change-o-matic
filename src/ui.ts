import type { MessageToMain, MessageToUI, BatchGroupResult, MergeGroup } from "./messages";
import type { PluginVariable, PluginCollection } from "./types";
import { createPicker } from "./ui/picker";

// Shared state
let collections: PluginCollection[] = [];
let activeTab: "single" | "batch" = "single";
let isLoading = false;

// Single merge state
let keepVar: PluginVariable | null = null;
let mergeVars: PluginVariable[] = [];
let previewCounts: Record<string, number> | null = null;
let singleResult: { replacedCount: number; deletedCount: number; warnings: string[] } | null = null;

// Batch state
interface BatchGroup {
  keep: PluginVariable;
  merges: PluginVariable[];
  counts?: Record<string, number>;
}
let batchGroups: BatchGroup[] = [];
let batchKeep: PluginVariable | null = null;
let batchMerges: PluginVariable[] = [];
let batchScanned = false;
let batchResults: BatchGroupResult[] | null = null;
let batchProgress: { index: number; total: number } | null = null;

function postToMain(msg: MessageToMain) {
  parent.postMessage({ pluginMessage: msg }, "*");
}

function findVar(id: string): PluginVariable | undefined {
  for (const c of collections) {
    for (const v of c.variables) {
      if (v.id === id) return v;
    }
  }
}

function hasVariables(): boolean {
  return collections.some((c) => c.variables.length > 0);
}

// ---- Conflict validation ----
function validateBatch(): string | null {
  const keepIds = new Set<string>();
  const mergeIds = new Set<string>();
  for (const g of batchGroups) {
    if (mergeIds.has(g.keep.id)) return `"${g.keep.name}" is used as both keep and merge target`;
    keepIds.add(g.keep.id);
    for (const m of g.merges) {
      if (keepIds.has(m.id)) return `"${m.name}" is used as both keep and merge target`;
      if (mergeIds.has(m.id)) return `"${m.name}" appears as a merge target in multiple groups`;
      mergeIds.add(m.id);
    }
  }
  return null;
}

// ---- Render ----
function render() {
  try {
    renderInner();
  } catch (e) {
    // Global error boundary
    const app = document.getElementById("app")!;
    app.innerHTML = "";
    const err = document.createElement("div");
    err.className = "error-boundary";
    err.innerHTML = `<h3>Something went wrong</h3><p>${e}</p>`;
    err.appendChild(makeBtn("Reload", "btn-reset", () => {
      postToMain({ type: "refresh-variables" });
    }));
    app.appendChild(err);
  }
}

function renderInner() {
  const app = document.getElementById("app")!;
  app.innerHTML = "";
  if (isLoading) app.classList.add("loading");
  else app.classList.remove("loading");

  // Empty state
  if (!hasVariables() && !singleResult && !batchResults) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.innerHTML = "<p>No variables found in this file.</p><p>Create some variables in Figma, then reopen this plugin.</p>";
    app.appendChild(empty);
    return;
  }

  // Tab bar
  const tabs = document.createElement("div");
  tabs.className = "tab-bar";
  for (const t of ["single", "batch"] as const) {
    const tab = document.createElement("button");
    tab.className = "tab" + (activeTab === t ? " active" : "");
    tab.textContent = t === "single" ? "Single Merge" : "Batch Mode";
    tab.addEventListener("click", () => { activeTab = t; render(); });
    tabs.appendChild(tab);
  }
  app.appendChild(tabs);

  if (activeTab === "single") renderSingle(app);
  else renderBatch(app);
}

// ---- Single merge ----
function renderSingle(app: HTMLElement) {
  if (singleResult) { renderSingleResults(app); return; }

  const form = document.createElement("div");
  form.className = "merge-form";

  form.appendChild(makeSection("Keep this variable",
    keepVar
      ? makeSelected(keepVar, () => { keepVar = null; mergeVars = []; previewCounts = null; render(); })
      : makePickerBtn("Select a variable to keep…", () => {
          createPicker(document.body, { collections, mode: "single",
            onSelect: (v) => { keepVar = v[0]; mergeVars = []; previewCounts = null; render(); }, onClose: () => {} });
        })
  ));

  if (keepVar) {
    const sec = makeSection("Merge these into it", null);
    if (mergeVars.length) sec.appendChild(makeChips(mergeVars, (id) => { mergeVars = mergeVars.filter((v) => v.id !== id); previewCounts = null; render(); }));
    sec.appendChild(makeMergePickerBtn(keepVar, mergeVars, (vars) => { mergeVars = [...mergeVars, ...vars]; previewCounts = null; render(); }));
    form.appendChild(sec);
  }

  if (previewCounts && mergeVars.length) form.appendChild(makePreview(mergeVars, previewCounts));

  if (keepVar && mergeVars.length) {
    const actions = document.createElement("div");
    actions.className = "merge-actions";
    actions.appendChild(makeBtn("Preview", "btn-preview", () => {
      isLoading = true; render();
      postToMain({ type: "scan-references", variableIds: mergeVars.map((v) => v.id) });
    }));
    const mergeBtn = makeBtn("Merge", "btn-merge", () => {
      if (!previewCounts || !keepVar) return;
      isLoading = true; render();
      postToMain({ type: "execute-merge", keepId: keepVar.id, mergeIds: mergeVars.map((v) => v.id) });
    });
    if (!previewCounts) (mergeBtn as HTMLButtonElement).disabled = true;
    actions.appendChild(mergeBtn);
    form.appendChild(actions);
  }

  app.appendChild(form);
}

function renderSingleResults(app: HTMLElement) {
  const banner = document.createElement("div");
  banner.className = "success-banner";
  banner.innerHTML = `<h3>Merge Complete</h3><p>Replaced ${singleResult!.replacedCount} reference${singleResult!.replacedCount !== 1 ? "s" : ""}.</p><p>Deleted ${singleResult!.deletedCount} variable${singleResult!.deletedCount !== 1 ? "s" : ""}.</p>`;

  if (singleResult!.warnings.length) {
    for (const w of singleResult!.warnings) {
      const warn = document.createElement("div");
      warn.className = "warning-msg";
      warn.textContent = w;
      banner.appendChild(warn);
    }
  }

  banner.appendChild(makeBtn("Start new merge", "btn-reset", () => {
    keepVar = null; mergeVars = []; previewCounts = null; singleResult = null; render();
    postToMain({ type: "refresh-variables" });
  }));
  app.appendChild(banner);
}

// ---- Batch mode ----
function renderBatch(app: HTMLElement) {
  if (batchResults) { renderBatchResults(app); return; }

  const form = document.createElement("div");
  form.className = "merge-form";

  form.appendChild(makeSection("Keep variable",
    batchKeep
      ? makeSelected(batchKeep, () => { batchKeep = null; batchMerges = []; render(); })
      : makePickerBtn("Select keep variable…", () => {
          createPicker(document.body, { collections, mode: "single",
            onSelect: (v) => { batchKeep = v[0]; batchMerges = []; render(); }, onClose: () => {} });
        })
  ));

  if (batchKeep) {
    const sec = makeSection("Merge variables", null);
    if (batchMerges.length) sec.appendChild(makeChips(batchMerges, (id) => { batchMerges = batchMerges.filter((v) => v.id !== id); render(); }));
    sec.appendChild(makeMergePickerBtn(batchKeep, batchMerges, (vars) => { batchMerges = [...batchMerges, ...vars]; render(); }));
    form.appendChild(sec);
  }

  if (batchKeep && batchMerges.length) {
    form.appendChild(makeBtn("Add to batch", "btn-preview", () => {
      batchGroups.push({ keep: batchKeep!, merges: [...batchMerges] });
      batchKeep = null; batchMerges = []; batchScanned = false; render();
    }));
  }

  app.appendChild(form);

  if (batchGroups.length) {
    const table = document.createElement("div");
    table.className = "batch-table";
    const header = document.createElement("div");
    header.className = "batch-header";
    header.textContent = `${batchGroups.length} merge group${batchGroups.length !== 1 ? "s" : ""} queued`;
    table.appendChild(header);

    for (let i = 0; i < batchGroups.length; i++) {
      const g = batchGroups[i];
      const row = document.createElement("div");
      row.className = "batch-row";
      const info = document.createElement("div");
      info.className = "batch-row-info";
      info.innerHTML = `<strong>${g.keep.name}</strong> <span class="batch-arrow">&#8592;</span> ${g.merges.map((m) => m.name).join(", ")}`;
      if (g.counts) {
        const total = g.merges.reduce((n, m) => n + (g.counts![m.id] || 0), 0);
        info.innerHTML += ` <span class="batch-count">(${total} ref${total !== 1 ? "s" : ""})</span>`;
      }
      row.appendChild(info);
      const removeBtn = document.createElement("button");
      removeBtn.className = "clear-btn";
      removeBtn.textContent = "\u00d7";
      removeBtn.addEventListener("click", () => { batchGroups.splice(i, 1); batchScanned = false; render(); });
      row.appendChild(removeBtn);
      table.appendChild(row);
    }

    const conflict = validateBatch();
    if (conflict) {
      const err = document.createElement("div");
      err.className = "batch-error";
      err.textContent = conflict;
      table.appendChild(err);
    }

    if (batchProgress) {
      const prog = document.createElement("div");
      prog.className = "batch-progress";
      prog.textContent = `Executing group ${batchProgress.index + 1} of ${batchProgress.total}\u2026`;
      table.appendChild(prog);
    }

    const actions = document.createElement("div");
    actions.className = "merge-actions";
    actions.appendChild(makeBtn("Scan all", "btn-preview", () => {
      isLoading = true; render();
      const allMergeIds = batchGroups.flatMap((g) => g.merges.map((m) => m.id));
      postToMain({ type: "scan-references", variableIds: allMergeIds });
    }));
    const execBtn = makeBtn("Merge all", "btn-merge", () => {
      if (!batchScanned || conflict) return;
      isLoading = true; render();
      const groups: MergeGroup[] = batchGroups.map((g) => ({ keepId: g.keep.id, mergeIds: g.merges.map((m) => m.id) }));
      postToMain({ type: "execute-batch", groups });
    });
    if (!batchScanned || conflict) (execBtn as HTMLButtonElement).disabled = true;
    actions.appendChild(execBtn);
    table.appendChild(actions);

    app.appendChild(table);
  }
}

function renderBatchResults(app: HTMLElement) {
  const div = document.createElement("div");
  div.className = "success-banner";
  div.innerHTML = "<h3>Batch Complete</h3>";

  let totalReplaced = 0, totalDeleted = 0;
  for (const r of batchResults!) {
    const v = findVar(r.keepId);
    const name = v ? v.name : r.keepId;
    const p = document.createElement("p");
    if (r.error) {
      p.innerHTML = `<strong>${name}</strong>: <span class="error-text">${r.error}</span>`;
    } else {
      p.textContent = `${name}: ${r.replacedCount} replaced, ${r.deletedCount} deleted`;
      totalReplaced += r.replacedCount;
      totalDeleted += r.deletedCount;
    }
    div.appendChild(p);

    if (r.warnings && r.warnings.length) {
      for (const w of r.warnings) {
        const warn = document.createElement("div");
        warn.className = "warning-msg";
        warn.textContent = w;
        div.appendChild(warn);
      }
    }
  }

  const summary = document.createElement("p");
  summary.innerHTML = `<strong>Total: ${totalReplaced} replaced, ${totalDeleted} deleted</strong>`;
  div.appendChild(summary);

  div.appendChild(makeBtn("Start new batch", "btn-reset", () => {
    batchGroups = []; batchKeep = null; batchMerges = []; batchScanned = false; batchResults = null; batchProgress = null; render();
    postToMain({ type: "refresh-variables" });
  }));
  app.appendChild(div);
}

// ---- Helpers ----
function makeSection(label: string, content: HTMLElement | null): HTMLElement {
  const sec = document.createElement("div");
  sec.className = "merge-section";
  const lbl = document.createElement("div");
  lbl.className = "merge-label";
  lbl.textContent = label;
  sec.appendChild(lbl);
  if (content) sec.appendChild(content);
  return sec;
}

function makeSelected(v: PluginVariable, onClear: () => void): HTMLElement {
  const sel = document.createElement("div");
  sel.className = "merge-selected";
  sel.innerHTML = `<div class="var-info"><span class="var-name">${v.name}</span><span class="var-collection">${v.collectionName}</span></div>`;
  const btn = document.createElement("button");
  btn.className = "clear-btn";
  btn.textContent = "\u00d7";
  btn.addEventListener("click", onClear);
  sel.appendChild(btn);
  return sel;
}

function makePickerBtn(text: string, onClick: () => void): HTMLElement {
  const btn = document.createElement("button");
  btn.className = "merge-select-btn";
  btn.textContent = text;
  btn.addEventListener("click", onClick);
  return btn;
}

function makeMergePickerBtn(keep: PluginVariable, existing: PluginVariable[], onSelect: (vars: PluginVariable[]) => void): HTMLElement {
  const excludeIds = new Set([keep.id, ...existing.map((v) => v.id)]);
  const filtered = collections.map((c) => ({ ...c, variables: c.variables.filter((v) => !excludeIds.has(v.id)) }));
  return makePickerBtn(existing.length ? "+ Add more\u2026" : "Select variables to merge\u2026", () => {
    createPicker(document.body, { collections: filtered, mode: "multi", typeFilter: keep.resolvedType, onSelect, onClose: () => {} });
  });
}

function makeChips(vars: PluginVariable[], onRemove: (id: string) => void): HTMLElement {
  const chips = document.createElement("div");
  chips.className = "merge-chips";
  for (const v of vars) {
    const chip = document.createElement("span");
    chip.className = "merge-chip";
    chip.textContent = v.name;
    const btn = document.createElement("button");
    btn.className = "remove-chip";
    btn.textContent = "\u00d7";
    btn.addEventListener("click", () => onRemove(v.id));
    chip.appendChild(btn);
    chips.appendChild(chip);
  }
  return chips;
}

function makePreview(vars: PluginVariable[], counts: Record<string, number>): HTMLElement {
  const preview = document.createElement("div");
  preview.className = "merge-preview";
  let total = 0;
  for (const v of vars) {
    const c = counts[v.id] || 0;
    total += c;
    const row = document.createElement("div");
    row.className = "merge-preview-row";
    row.innerHTML = `<span>${v.name}</span><span>${c} ref${c !== 1 ? "s" : ""}</span>`;
    preview.appendChild(row);
  }
  const totalRow = document.createElement("div");
  totalRow.className = "merge-preview-row merge-preview-total";
  totalRow.innerHTML = `<span>Total</span><span>${total} ref${total !== 1 ? "s" : ""}</span>`;
  preview.appendChild(totalRow);
  return preview;
}

function makeBtn(text: string, cls: string, onClick: () => void): HTMLElement {
  const btn = document.createElement("button");
  btn.className = cls;
  btn.textContent = text;
  btn.addEventListener("click", onClick);
  return btn;
}

// ---- Message handling ----
window.onmessage = (event: MessageEvent) => {
  const msg = event.data.pluginMessage as MessageToUI;
  if (!msg) return;

  if (msg.type === "variables-loaded") {
    collections = msg.collections;
    render();
  } else if (msg.type === "scan-complete") {
    if (activeTab === "single") {
      previewCounts = msg.referenceCounts;
    } else {
      for (const g of batchGroups) {
        g.counts = {};
        for (const m of g.merges) {
          g.counts[m.id] = msg.referenceCounts[m.id] || 0;
        }
      }
      batchScanned = true;
    }
    isLoading = false;
    render();
  } else if (msg.type === "replace-complete") {
    singleResult = { replacedCount: msg.replacedCount, deletedCount: msg.deletedCount, warnings: msg.warnings };
    isLoading = false;
    render();
  } else if (msg.type === "batch-progress") {
    batchProgress = { index: msg.groupIndex, total: msg.totalGroups };
    render();
  } else if (msg.type === "batch-complete") {
    batchResults = msg.results;
    batchProgress = null;
    isLoading = false;
    render();
  } else if (msg.type === "error") {
    isLoading = false;
    alert(msg.message);
    render();
  }
};

postToMain({ type: "ping" });
