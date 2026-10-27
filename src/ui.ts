import type { MessageToMain, MessageToUI } from "./messages";
import type { PluginVariable, PluginCollection } from "./types";
import { createPicker } from "./ui/picker";
import { showConfirmation } from "./ui/confirmation-dialog";

let collections: PluginCollection[] = [];
let isLoading = false;

let keepVar: PluginVariable | null = null;
let mergeVars: PluginVariable[] = [];
let previewCounts: { nodeBindings: Record<string, number>; styleBindings: Record<string, number>; variableAliases: Record<string, number> } | null = null;
let singleResult: { replacedCount: number; deletedCount: number; warnings: string[] } | null = null;
let progressInfo: { operation: string; scanned: number; total: number } | null = null;

function postToMain(msg: MessageToMain) {
  parent.postMessage({ pluginMessage: msg }, "*");
}

function hasVariables(): boolean {
  return collections.some((c) => c.variables.length > 0);
}

function render() {
  try {
    renderInner();
  } catch (e) {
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

  if (progressInfo) {
    renderProgress(app);
    return;
  }

  if (!hasVariables() && !singleResult) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.innerHTML = "<p>No variables found in this file.</p><p>Create some variables in Figma, then reopen this plugin.</p>";
    app.appendChild(empty);
    return;
  }

  if (singleResult) { 
    renderSingleResults(app); 
    return; 
  }

  renderSingle(app);
}

function renderSingle(app: HTMLElement) {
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
    const mergeBtn = makeBtn("Merge", "btn-merge", async () => {
      if (!previewCounts || !keepVar) return;
      
      const totalRefs = Object.values(previewCounts.nodeBindings).reduce((sum, count) => sum + count, 0) +
                        Object.values(previewCounts.styleBindings).reduce((sum, count) => sum + count, 0) +
                        Object.values(previewCounts.variableAliases).reduce((sum, count) => sum + count, 0);
      const needsConfirmation = totalRefs > 10 || mergeVars.length > 1;
      
      if (needsConfirmation) {
        const confirmed = await showConfirmation({
          title: "Confirm Merge",
          message: `This will replace ${totalRefs} reference${totalRefs !== 1 ? "s" : ""} across ${mergeVars.length} variable${mergeVars.length !== 1 ? "s" : ""}. Source variables are deleted only after verification. Continue?`,
          confirmText: "Merge",
          cancelText: "Cancel",
          destructive: true,
        });
        
        if (!confirmed) return;
      }
      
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
  banner.className = singleResult!.warnings.length ? "error-banner" : "success-banner";
  banner.innerHTML = `<h3>${singleResult!.warnings.length ? "Merge needs attention" : "Merge Complete"}</h3><p>Replaced ${singleResult!.replacedCount} reference${singleResult!.replacedCount !== 1 ? "s" : ""}.</p><p>Deleted ${singleResult!.deletedCount} variable${singleResult!.deletedCount !== 1 ? "s" : ""}.</p>`;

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

function makePreview(vars: PluginVariable[], counts: { nodeBindings: Record<string, number>; styleBindings: Record<string, number>; variableAliases: Record<string, number> }): HTMLElement {
  const preview = document.createElement("div");
  preview.className = "merge-preview";
  let totalNodes = 0;
  let totalAliases = 0;
  let totalStyles = 0;
  
  for (const v of vars) {
    const nodeCount = counts.nodeBindings[v.id] || 0;
    const aliasCount = counts.variableAliases[v.id] || 0;
    const styleCount = counts.styleBindings[v.id] || 0;
    const total = nodeCount + aliasCount + styleCount;
    totalStyles += styleCount;
    totalNodes += nodeCount;
    totalAliases += aliasCount;
    
    const row = document.createElement("div");
    row.className = "merge-preview-row";
    
    const nameSpan = document.createElement("span");
    nameSpan.textContent = v.name;
    row.appendChild(nameSpan);
    
    const countSpan = document.createElement("span");
    countSpan.textContent = `${total} ref${total !== 1 ? "s" : ""} (${nodeCount} nodes, ${styleCount} styles, ${aliasCount} aliases)`;
    row.appendChild(countSpan);
    
    preview.appendChild(row);
  }
  
  const totalRow = document.createElement("div");
  totalRow.className = "merge-preview-row merge-preview-total";
  
  const totalLabel = document.createElement("span");
  totalLabel.textContent = "Total";
  totalRow.appendChild(totalLabel);
  
  const totalCount = totalNodes + totalAliases + totalStyles;
  const totalCountSpan = document.createElement("span");
  totalCountSpan.textContent = `${totalCount} refs (${totalNodes} nodes, ${totalStyles} styles, ${totalAliases} aliases)`;
  totalRow.appendChild(totalCountSpan);
  
  preview.appendChild(totalRow);
  return preview;
}

function renderProgress(app: HTMLElement) {
  const progressDiv = document.createElement("div");
  progressDiv.className = "progress-indicator";
  
  const spinner = document.createElement("div");
  spinner.className = "progress-spinner";
  progressDiv.appendChild(spinner);
  
  const operationText = progressInfo!.operation === "scan" ? "Scanning" : "Replacing";
  const message = document.createElement("div");
  message.className = "progress-message";
  
  if (progressInfo!.total > 0) {
    const percent = Math.round((progressInfo!.scanned / progressInfo!.total) * 100);
    message.textContent = `${operationText} nodes… ${progressInfo!.scanned}/${progressInfo!.total} (${percent}%)`;
  } else {
    message.textContent = `${operationText} nodes…`;
  }
  
  progressDiv.appendChild(message);
  app.appendChild(progressDiv);
}

function makeBtn(text: string, cls: string, onClick: () => void): HTMLElement {
  const btn = document.createElement("button");
  btn.className = cls;
  btn.textContent = text;
  btn.addEventListener("click", onClick);
  return btn;
}

function renderExecutionError(message: string) {
  const app = document.getElementById("app")!;
  app.innerHTML = "";
  app.classList.remove("loading");

  const errorBanner = document.createElement("div");
  errorBanner.className = "error-banner";
  const heading = document.createElement("h3");
  heading.textContent = "Execution Error";
  const detail = document.createElement("p");
  detail.textContent = message;
  errorBanner.append(heading, detail);
  errorBanner.appendChild(makeBtn("Refresh Variables", "btn-reset", () => {
    keepVar = null; 
    mergeVars = []; 
    previewCounts = null; 
    singleResult = null; 
    render();
    postToMain({ type: "refresh-variables" });
  }));
  app.appendChild(errorBanner);
}

window.onmessage = (event: MessageEvent) => {
  const msg = event.data.pluginMessage as MessageToUI;
  if (!msg) return;

  if (msg.type === "variables-loaded") {
    collections = msg.collections;
    render();
  } else if (msg.type === "progress-update") {
    progressInfo = { operation: msg.operation, scanned: msg.scanned, total: msg.total };
    render();
  } else if (msg.type === "scan-complete") {
    progressInfo = null;
    previewCounts = { nodeBindings: msg.nodeBindings, styleBindings: msg.styleBindings, variableAliases: msg.variableAliases };
    isLoading = false;
    render();
  } else if (msg.type === "replace-complete") {
    progressInfo = null;
    singleResult = { replacedCount: msg.replacedCount, deletedCount: msg.deletedCount, warnings: msg.warnings };
    isLoading = false;
    render();
  } else if (msg.type === "error") {
    progressInfo = null;
    isLoading = false;
    alert(msg.message);
    render();
  } else if (msg.type === "execution-error") {
    progressInfo = null;
    isLoading = false;
    renderExecutionError(msg.message);
  }
};

postToMain({ type: "ping" });
