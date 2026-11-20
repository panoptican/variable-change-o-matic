import "!./ui/confirmation-dialog.css";
import { Component, Fragment, h } from "preact";
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import {
  Banner,
  Bold,
  Button,
  Columns,
  Container,
  Disclosure,
  IconButton,
  IconClose16,
  IconInfo16,
  IconWarning16,
  LoadingIndicator,
  Muted,
  Stack,
  Text,
  VerticalSpace,
  render,
} from "@create-figma-plugin/ui";
import type { MessageToMain, MessageToUI } from "./messages";
import type { PluginCollection, PluginVariable, VariableResolvedType } from "./types";
import type { ProgressDetail } from "./traverse";
import { groupIssuesBySource } from "./issues";
import { blockingIssues, publishedSources, rewriteCount, type PreviewReport } from "./preview";
import { Picker } from "./ui/picker";
import { showConfirmation } from "./ui/confirmation-dialog";
import { mergeConfirmation } from "./ui/confirm-copy";
import { DangerBox } from "./ui/danger-box";
import { IssueList } from "./ui/issue-list";
import { ResultsView, type MergeSummary } from "./ui/results";
import { reconcileSelection } from "./ui/selection";
import { displayValue, nameList, splitName } from "./ui/names";
import styles from "./ui/styles.css";

type InlineError = { title: string; message: string };
type Progress = { operation: "scan" | "replace"; scanned: number; total: number; detail?: ProgressDetail };
type PickerRequest = {
  /** Variables not to offer. The list itself is read live, so a refresh reaches an open picker. */
  exclude?: string[];
  mode: "single" | "multi";
  title: string;
  typeFilter?: VariableResolvedType;
  onSelect: (vars: PluginVariable[]) => void;
};

function postToMain(msg: MessageToMain) {
  parent.postMessage({ pluginMessage: msg }, "*");
}

const plural = (n: number, word: string, many = `${word}s`) => `${n.toLocaleString()} ${n === 1 ? word : many}`;

const droppedNotice = (names: string[]) =>
  `${names.join(", ")} ${names.length === 1 ? "is" : "are"} no longer in this file, so ${names.length === 1 ? "it was" : "they were"} removed.`;

function Plugin() {
  const [collections, setCollections] = useState<PluginCollection[]>([]);
  const [keepVar, setKeepVar] = useState<PluginVariable | null>(null);
  const [mergeVars, setMergeVars] = useState<PluginVariable[]>([]);
  const [previewCounts, setPreviewCounts] = useState<PreviewReport | null>(null);
  const [summary, setSummary] = useState<MergeSummary | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  // Anything that stopped before the file changed (a failed check, a refused merge) is
  // shown above the footer, with the user's choices intact.
  const [inlineError, setInlineError] = useState<InlineError | null>(null);
  // A neutral note about the form itself, such as a chosen variable that has gone.
  const [notice, setNotice] = useState<string | null>(null);
  const [picker, setPicker] = useState<PickerRequest | null>(null);
  const [cancelRequested, setCancelRequested] = useState(false);
  // B-06: the file changed in a way that can change the counts since they were checked.
  const [previewStale, setPreviewStale] = useState(false);
  // Read out by screen readers when it changes; the screens themselves change silently.
  const [announcement, setAnnouncement] = useState("");
  // Variable lists received, and how many had arrived when the result screen opened.
  const loads = useRef(0);
  const summaryLoads = useRef(0);
  // The choices a running merge was started with, for its result screen.
  const merging = useRef<{ keep: PluginVariable; sources: PluginVariable[] } | null>(null);
  // Latest list, for handlers created before it arrived.
  const collectionsRef = useRef<PluginCollection[]>([]);
  collectionsRef.current = collections;
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      const msg = event.data.pluginMessage as MessageToUI;
      if (!msg) return;
      if (msg.type === "variables-loaded") {
        loads.current++;
        setCollections(msg.collections);
      } else if (msg.type === "references-changed") {
        setPreviewStale(true);
      } else if (msg.type === "progress-update") {
        setProgress({ operation: msg.operation, scanned: msg.scanned, total: msg.total, detail: msg.detail });
      } else if (msg.type === "scan-canceled") {
        setProgress(null);
        setAnnouncement("Check canceled.");
      } else if (msg.type === "scan-complete") {
        setProgress(null);
        setPreviewCounts(msg.report);
        setPreviewStale(false);
        const problems = blockingIssues(msg.report).length;
        setAnnouncement(
          problems
            ? `${plural(problems, "problem")} stop this merge.`
            : `References checked. ${plural(rewriteCount(msg.report), "reference")} will move.`
        );
      } else if (msg.type === "merge-complete") {
        setProgress(null);
        summaryLoads.current = loads.current;
        if (merging.current) setSummary({ ...merging.current, result: msg.result });
        if (msg.recordId) postToMain({ type: "result-seen", id: msg.recordId });
        setAnnouncement(
          msg.result.outcome === "complete" ? "Merge complete." : msg.result.outcome === "stopped" ? "Merge stopped. Nothing changed." : "Merge incomplete."
        );
      } else if (msg.type === "last-merge") {
        // B-09: a result an earlier session never showed. Only shown on an idle form.
        if (!merging.current) {
          const { keep, sources, result, at, issueCount, id } = msg.record;
          summaryLoads.current = loads.current;
          setSummary({ keep, sources, result, recorded: { at, issueCount } });
          postToMain({ type: "result-seen", id });
        }
      } else if (msg.type === "merge-failed") {
        setProgress(null);
        const empty = { outcome: "incomplete" as const, replacedCount: 0, replacedPerVariable: {}, deletedCount: 0, deletedIds: [], issues: [] };
        if (merging.current) setSummary({ ...merging.current, result: empty, failure: msg.message });
        setAnnouncement("Merge stopped unexpectedly.");
      } else if (msg.type === "merge-refused") {
        setProgress(null);
        setPreviewCounts(null);
        setInlineError({ title: "Couldn’t merge", message: msg.message });
        setAnnouncement(`Couldn’t merge. ${msg.message}`);
      } else if (msg.type === "scan-failed") {
        setProgress(null);
        setInlineError({ title: "Couldn’t check references", message: msg.message });
        setAnnouncement(`Couldn’t check references. ${msg.message}`);
      }
    }
    window.addEventListener("message", onMessage);
    // Preact attaches this listener after the first render, so the variables main sends at
    // startup can arrive before anyone is listening. Ask again now that we are.
    postToMain({ type: "refresh-variables" });
    postToMain({ type: "get-last-merge" });
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // B-06: Figma sends no event for variable edits, so ask for a fresh list whenever the
  // user comes back to the window, at most every 1.5 seconds.
  useEffect(() => {
    let last = 0;
    const refresh = () => {
      if (Date.now() - last < 1500) return;
      last = Date.now();
      postToMain({ type: "refresh-variables" });
    };
    window.addEventListener("focus", refresh);
    document.documentElement.addEventListener("pointerenter", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.documentElement.removeEventListener("pointerenter", refresh);
    };
  }, []);

  // B-06: a fresh list renames the chosen variables and drops any that are gone.
  useEffect(() => {
    if (summary || progress || (!keepVar && mergeVars.length === 0)) return;
    const next = reconcileSelection({ keep: keepVar, sources: mergeVars }, collections);
    setKeepVar(next.keep);
    setMergeVars(next.sources);
    if (next.dropped.length) {
      setPreviewCounts(null);
      setNotice(droppedNotice(next.dropped));
    }
  }, [collections]);

  // An error appears at the foot of the form, by the action that caused it.
  useEffect(() => {
    if (inlineError) errorRef.current?.scrollIntoView({ block: "nearest" });
  }, [inlineError]);

  function resetAndRefresh() {
    setKeepVar(null);
    setMergeVars([]);
    setPreviewCounts(null);
    setSummary(null);
    setInlineError(null);
    setNotice(null);
    postToMain({ type: "refresh-variables" });
  }

  /** Back to the form after a merge that didn't finish, with the same choices, less any now gone. */
  function backToMerge() {
    if (!summary) return;
    const next = reconcileSelection({ keep: summary.keep, sources: summary.sources }, collectionsRef.current);
    setKeepVar(next.keep);
    setMergeVars(next.sources);
    setPreviewCounts(null);
    setSummary(null);
    setInlineError(null);
    setNotice(next.dropped.length ? droppedNotice(next.dropped) : null);
  }

  function selectNode(nodeId: string) {
    postToMain({ type: "select-node", nodeId });
  }

  function chooseKeep(v: PluginVariable) {
    if (v.id === keepVar?.id) return;
    setKeepVar(v);
    // Sources were chosen for the old keep variable's type; a new one starts the list again.
    setMergeVars([]);
    setPreviewCounts(null);
    setInlineError(null);
  }

  function updateMerge(vars: PluginVariable[]) {
    setMergeVars(vars);
    setPreviewCounts(null);
    setInlineError(null);
  }

  function check() {
    if (!keepVar) return;
    setInlineError(null);
    setNotice(null);
    setCancelRequested(false);
    // Show progress in the footer on the click, before main sends its first update.
    setProgress({ operation: "scan", scanned: 0, total: 0 });
    postToMain({ type: "scan-references", keepId: keepVar.id, sourceIds: mergeVars.map((v) => v.id) });
  }

  async function merge() {
    if (!previewCounts || !keepVar) return;
    // B-03: every merge deletes its sources, so every merge is confirmed.
    const confirmed = await showConfirmation({ ...mergeConfirmation(keepVar, mergeVars, previewCounts), confirmText: "Merge", cancelText: "Cancel", destructive: true });
    if (!confirmed) return;
    setInlineError(null);
    setNotice(null);
    merging.current = { keep: keepVar, sources: mergeVars };
    setProgress({ operation: "replace", scanned: 0, total: 0 });
    postToMain({ type: "execute-merge", keepId: keepVar.id, mergeIds: mergeVars.map((v) => v.id) });
  }

  function openKeepPicker() {
    setPicker({ mode: "single", title: "Choose variable to keep", onSelect: (v) => chooseKeep(v[0]) });
  }

  function openMergePicker() {
    if (!keepVar) return;
    setPicker({
      exclude: [keepVar.id, ...mergeVars.map((v) => v.id)],
      mode: "multi",
      title: `Merge into ${splitName(keepVar.name).leaf}`,
      typeFilter: keepVar.resolvedType,
      // B-19: Add is off with nothing ticked, so the counts can't be cleared for nothing.
      onSelect: (vars) => {
        if (vars.length) updateMerge([...mergeVars, ...vars]);
      },
    });
  }

  // B-05: anything that would stop the merge turns Merge off before the user confirms.
  const blockers = previewCounts ? blockingIssues(previewCounts) : [];
  // B-06: sources a finished merge deleted that a later list has again, as after an Undo.
  const present = new Set(collections.flatMap((c) => c.variables.map((v) => v.id)));
  const undone =
    summary && loads.current > summaryLoads.current
      ? summary.sources.filter((s) => summary.result.deletedIds.includes(s.id) && present.has(s.id)).map((s) => s.name)
      : [];
  const busy = progress !== null;
  const cancelScan =
    progress?.operation === "scan"
      ? () => {
          setCancelRequested(true);
          postToMain({ type: "cancel-scan" });
        }
      : undefined;

  let body: ComponentChildren;
  let footer: ComponentChildren = null;
  if (summary) {
    body = <ResultsView summary={summary} undone={undone} onSelectNode={selectNode} />;
    footer =
      summary.result.outcome === "complete" && !summary.failure ? (
        <Button secondary fullWidth onClick={resetAndRefresh}>
          Start another merge
        </Button>
      ) : (
        <Columns space="extraSmall">
          <Button secondary fullWidth onClick={backToMerge}>
            Back to merge
          </Button>
          <Button secondary fullWidth onClick={resetAndRefresh}>
            Start over
          </Button>
        </Columns>
      );
  } else if (!collections.some((c) => c.variables.length > 0)) {
    body = (
      <Stack space="small">
        <Text>
          <Bold>No variables yet</Bold>
        </Text>
        <Text>
          <Muted>This file has no local variables. Create some in Figma and they appear here when you come back to this window.</Muted>
        </Text>
      </Stack>
    );
  } else {
    body = (
      <MergeForm
        busy={busy}
        notice={notice}
        keepVar={keepVar}
        mergeVars={mergeVars}
        report={previewCounts}
        blockers={blockers}
        onChooseKeep={openKeepPicker}
        onAddSources={openMergePicker}
        onRemoveSource={(id) => updateMerge(mergeVars.filter((m) => m.id !== id))}
        onSelectNode={selectNode}
      />
    );
    if (keepVar && mergeVars.length > 0) {
      footer = busy ? (
        <FooterProgress progress={progress!} cancelRequested={cancelRequested} onCancel={cancelScan} />
      ) : (
        <FormFooter
          keepVar={keepVar}
          mergeVars={mergeVars}
          report={previewCounts}
          stale={previewStale}
          problems={blockers.length}
          onCheck={check}
          onMerge={merge}
        />
      );
    }
  }

  return (
    <div class={styles.app}>
      {/* While the picker covers the window, the form behind it takes no focus, clicks or
          screen-reader attention: inert, not just aria-hidden, so Tab can't reach it. */}
      <div class={styles.scroll} inert={picker ? true : undefined}>
        <Container space="medium">
          <VerticalSpace space="medium" />
          {body}
          {inlineError && !summary && (
            <div ref={errorRef} class={styles.inlineError}>
              <DangerBox title={inlineError.title} message={inlineError.message} onDismiss={() => setInlineError(null)} />
            </div>
          )}
          <VerticalSpace space="medium" />
        </Container>
      </div>
      {footer && (
        <div class={styles.footer} inert={picker ? true : undefined}>
          {footer}
        </div>
      )}
      {picker && (
        <Picker
          collections={collections.map((c) => ({ ...c, variables: c.variables.filter((v) => !picker.exclude?.includes(v.id)) }))}
          mode={picker.mode}
          title={picker.title}
          typeFilter={picker.typeFilter}
          onSelect={(vars) => {
            setPicker(null);
            picker.onSelect(vars);
          }}
          onClose={() => setPicker(null)}
        />
      )}
      <div class={styles.srOnly} role="status" aria-live="polite">
        {announcement}
      </div>
    </div>
  );
}

/** The two steps: the variable to keep, then the ones to merge into it, with what checking found. */
function MergeForm({
  busy,
  notice,
  keepVar,
  mergeVars,
  report,
  blockers,
  onChooseKeep,
  onAddSources,
  onRemoveSource,
  onSelectNode,
}: {
  busy: boolean;
  notice: string | null;
  keepVar: PluginVariable | null;
  mergeVars: PluginVariable[];
  report: PreviewReport | null;
  blockers: ReturnType<typeof blockingIssues>;
  onChooseKeep: () => void;
  onAddSources: () => void;
  onRemoveSource: (id: string) => void;
  onSelectNode: (nodeId: string) => void;
}) {
  return (
    // Disabled while a check or merge runs; the footer shows the progress.
    <fieldset class={styles.form} disabled={busy}>
      {notice && <Banner icon={<IconInfo16 />}>{notice}</Banner>}

      <Step label="Keep this variable">
        {keepVar ? (
          <KeepCard variable={keepVar} onChange={onChooseKeep} />
        ) : (
          <Button secondary fullWidth onClick={onChooseKeep}>
            Choose variable to keep
          </Button>
        )}
      </Step>

      {keepVar && (
        <Step label="Merge these into it">
          {mergeVars.length > 0 && (
            <ul class={styles.sourceList}>
              {mergeVars.map((v) => (
                <SourceRow key={v.id} variable={v} counts={report?.sources[v.id]} onRemove={() => onRemoveSource(v.id)} />
              ))}
            </ul>
          )}
          {mergeVars.length > 0 ? (
            <button class={styles.addRow} onClick={onAddSources}>
              + Add variables
            </button>
          ) : (
            <Button secondary fullWidth onClick={onAddSources}>
              Choose variables to merge
            </Button>
          )}
        </Step>
      )}

      {report && mergeVars.length > 0 && <UsageDetails report={report} />}
      {report && <PublishedNotice vars={mergeVars} report={report} />}
      {report && blockers.length > 0 && keepVar && (
        <Step label="What stops this merge">
          <IssueList
            issues={blockers}
            groups={groupIssuesBySource(blockers, mergeVars)}
            copyHeading={`Variable Change-o-Matic: problems that stop merging ${mergeVars.map((v) => v.name).join(", ")} into ${keepVar.name}`}
            onSelectNode={onSelectNode}
          />
        </Step>
      )}
    </fieldset>
  );
}

/** Step labels lead in sentence-case bold, primary text, 8px above their content. */
function Step({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <section class={styles.step}>
      <Text>
        <Bold>{label}</Bold>
      </Text>
      {children}
    </section>
  );
}

function Swatch({ variable: v }: { variable: PluginVariable }) {
  return v.resolvedType === "COLOR" && v.colorHex ? <span class={styles.swatch} style={{ backgroundColor: v.colorHex }} /> : null;
}

/**
 * The one filled surface in the form. The leaf name reads first; the group and collection
 * follow, muted. Clicking it changes the variable, so there is no × to clear it by accident.
 */
function KeepCard({ variable: v, onChange }: { variable: PluginVariable; onChange: () => void }) {
  const { group, leaf } = splitName(v.name);
  const value = v.resolvedType === "COLOR" ? null : displayValue(v);
  return (
    <button class={styles.keepCard} onClick={onChange} title={`${v.name} · ${v.collectionName}`} aria-label={`${v.name} in ${v.collectionName}. Change the variable to keep`}>
      <Swatch variable={v} />
      <span class={styles.keepText}>
        <span class={styles.keepLeaf}>{leaf}</span>
        <span class={styles.keepMeta}>
          {group && <span class={styles.keepGroup}>{group}</span>}
          {/* Flex trims a leading space, so the separator's spaces are non-breaking. */}
          <span class={styles.keepCollection}>{group ? `\u00a0·\u00a0${v.collectionName}` : v.collectionName}</span>
        </span>
      </span>
      {value && <span class={styles.keepValue}>{value}</span>}
      <span class={styles.keepChange} aria-hidden="true">
        Change
      </span>
    </button>
  );
}

/**
 * A plain row per source: swatch, name (the group truncates before the leaf), then the
 * collection before a check, or one number after it, then remove.
 */
function SourceRow({ variable: v, counts, onRemove }: { variable: PluginVariable; counts?: PreviewReport["sources"][string]; onRemove: () => void }) {
  const { group, leaf } = splitName(v.name);
  let meta: ComponentChildren = <Muted>{v.collectionName}</Muted>;
  if (counts) {
    const total = counts.nodes + counts.styles + counts.aliases;
    if (counts.blockers.length) meta = <span class={styles.dangerText}>{`${counts.blockers.length.toLocaleString()} can’t be merged`}</span>;
    else if (total === 0) meta = <Muted>unused</Muted>;
    else meta = plural(total, "reference");
  }
  return (
    <li class={styles.sourceRow}>
      <Swatch variable={v} />
      <span class={styles.sourceName} title={v.name}>
        {group && <span class={styles.sourceGroup}>{`${group}/`}</span>}
        <span class={styles.sourceLeaf}>{leaf}</span>
      </span>
      <span class={styles.sourceMeta}>{meta}</span>
      <IconButton onClick={onRemove} aria-label={`Remove ${v.name}`} title="Remove">
        <IconClose16 />
      </IconButton>
    </li>
  );
}

/** The layer, style and alias split, closed by default; the rows show one number each. */
function UsageDetails({ report }: { report: PreviewReport }) {
  const [open, setOpen] = useState(false);
  const totals = Object.values(report.sources).reduce(
    (sum, source) => ({ nodes: sum.nodes + source.nodes, styles: sum.styles + source.styles, aliases: sum.aliases + source.aliases }),
    { nodes: 0, styles: 0, aliases: 0 }
  );
  return (
    <div class={styles.usage}>
      <Disclosure open={open} title="Where these are used" onClick={() => setOpen(!open)}>
        <div class={styles.usageRows}>
          <UsageRow label="Layers" value={totals.nodes} />
          <UsageRow label="Styles" value={totals.styles} />
          <UsageRow label="Variable aliases" value={totals.aliases} />
          <div class={styles.usageNote}>Layers that take a binding from a style or main component move with it, so they aren’t counted again.</div>
        </div>
      </Disclosure>
    </div>
  );
}

function UsageRow({ label, value }: { label: string; value: number }) {
  return (
    <div class={styles.usageRow}>
      <span>{label}</span>
      <span class={styles.usageValue}>{value.toLocaleString()}</span>
    </div>
  );
}

/** B-08: deleting a published variable breaks other files once the library update is published. */
function PublishedNotice({ vars, report }: { vars: PluginVariable[]; report: PreviewReport }) {
  const { published, unknown } = publishedSources(report);
  if (!published.length && !unknown.length) return null;
  const named = (ids: string[]) => vars.filter((v) => ids.includes(v.id)).map((v) => v.name).join(", ");
  const it = published.length === 1 ? "it" : "them";
  return (
    <Banner icon={<IconWarning16 />} variant="warning">
      {published.length > 0 && (
        <Fragment>
          <Bold>{`Published: ${named(published)}.`}</Bold>
          {` Merging deletes ${it}. Files that use ${it} from this library lose ${it} once you publish the update, and this plugin can’t check those files.`}
        </Fragment>
      )}
      {unknown.length > 0 && ` Couldn’t check whether ${named(unknown)} ${unknown.length === 1 ? "is" : "are"} published.`}
    </Banner>
  );
}

/**
 * One action, stated as its consequence. Before a check it is "Check references"; once the
 * counts are current and nothing stops the merge, it is the merge itself, in danger red,
 * the only red in the window.
 */
function FormFooter({
  keepVar,
  mergeVars,
  report,
  stale,
  problems,
  onCheck,
  onMerge,
}: {
  keepVar: PluginVariable;
  mergeVars: PluginVariable[];
  report: PreviewReport | null;
  stale: boolean;
  problems: number;
  onCheck: () => void;
  onMerge: () => void;
}) {
  let line: ComponentChildren;
  let action: ComponentChildren;
  const checkAgain = (
    <Button secondary fullWidth onClick={onCheck}>
      Check again
    </Button>
  );
  if (!report) {
    line = <Muted>Check where these are used before merging.</Muted>;
    action = (
      <Button secondary fullWidth onClick={onCheck}>
        Check references
      </Button>
    );
  } else if (stale) {
    line = <Muted>The file changed after the last check.</Muted>;
    action = checkAgain;
  } else if (problems) {
    line = <span class={styles.dangerText}>{`${plural(problems, "problem")} stop this merge. Fix them in Figma, or remove their sources, then check again.`}</span>;
    action = checkAgain;
  } else {
    const leafs = mergeVars.map((v) => splitName(v.name).leaf);
    line = `${plural(rewriteCount(report), "reference")} move to ${splitName(keepVar.name).leaf}. ${nameList(leafs)} ${mergeVars.length === 1 ? "is" : "are"} deleted.`;
    action = (
      <Button danger fullWidth onClick={onMerge}>
        {`Merge and delete ${plural(mergeVars.length, "variable")}`}
      </Button>
    );
  }
  return (
    <div class={styles.footerStack}>
      <div class={styles.footerLine}>{line}</div>
      {action}
    </div>
  );
}

/**
 * Check and merge progress, in the footer, so the form stays in view. Every line keeps one
 * height and one place whatever it says, so nothing jumps and Cancel stays under the pointer.
 */
function FooterProgress({ progress, cancelRequested, onCancel }: { progress: Progress; cancelRequested: boolean; onCancel?: () => void }) {
  const { detail, scanned, total } = progress;
  const title = progress.operation === "scan" ? "Checking references" : "Merging";
  // Merge sends no layer counts when it reuses the check's walk, only while it walks the file.
  let copy = progress.operation === "scan" ? "Starting…" : "Replacing references, then checking the whole file…";
  let where = "";
  let fraction = 0;
  if (detail?.phase === "collecting") {
    copy = `Gathering layers · page ${detail.pageIndex + 1} of ${detail.pageCount}` + (total ? ` · ${total.toLocaleString()} so far` : "");
    where = detail.pageName;
    // Gathering is the quick first pass; give it the first tenth of the bar.
    fraction = (detail.pageIndex / Math.max(detail.pageCount, 1)) * 0.1;
  } else if (detail?.phase === "inspecting" && total > 0) {
    copy = `${scanned.toLocaleString()} of ${total.toLocaleString()} layers · ${Math.round((scanned / total) * 100)}%`;
    where = detail.pageCount > 1 ? `${detail.pageName} · page ${detail.pageIndex + 1} of ${detail.pageCount}` : detail.pageName;
    fraction = 0.1 + (scanned / total) * 0.9;
  }
  return (
    <div class={styles.footerStack}>
      <div class={styles.progressRow}>
        <LoadingIndicator />
        <span class={styles.progressText}>
          <Bold>{title}</Bold>
          <span class={styles.progressCopy}>{`\u00a0·\u00a0${copy}`}</span>
        </span>
        <span class={styles.progressWhere} title={where}>
          {where}
        </span>
      </div>
      <div class={styles.progressRow}>
        <div
          class={styles.progressTrack}
          role="progressbar"
          aria-label={title}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(fraction * 100)}
        >
          <div class={styles.progressFill} style={{ width: `${fraction * 100}%` }} />
        </div>
        {onCancel && (
          <Button secondary disabled={cancelRequested} onClick={onCancel}>
            {cancelRequested ? "Canceling…" : "Cancel"}
          </Button>
        )}
      </div>
    </div>
  );
}

/** Replaces the old try/catch around render(): shows a fallback instead of a blank panel. */
class ErrorBoundary extends Component<{ children: ComponentChildren }, { error: unknown }> {
  state = { error: null as unknown };

  componentDidCatch(error: unknown) {
    this.setState({ error });
  }

  render() {
    if (this.state.error === null) return this.props.children;
    return (
      <Container space="medium">
        <VerticalSpace space="medium" />
        <Stack space="small">
          <DangerBox title="Something went wrong" message={String(this.state.error)} />
          <Button
            secondary
            fullWidth
            onClick={() => {
              this.setState({ error: null });
              postToMain({ type: "refresh-variables" });
            }}
          >
            Reload
          </Button>
        </Stack>
      </Container>
    );
  }
}

function App() {
  return (
    <ErrorBoundary>
      <Plugin />
    </ErrorBoundary>
  );
}

export default render(App);
