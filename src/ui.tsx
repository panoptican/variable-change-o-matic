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
import { blockingIssues, publishedSources, type PreviewReport } from "./preview";
import { mergeConfirmation } from "./ui/confirm-copy";
import { IssueList } from "./ui/issue-list";
import { Picker } from "./ui/picker";
import { showConfirmation } from "./ui/confirmation-dialog";
import { DangerBox } from "./ui/danger-box";
import { ResultsView, type MergeSummary } from "./ui/results";
import { reconcileSelection } from "./ui/selection";
import styles from "./ui/styles.css";

type InlineError = { title: string; message: string };
type Progress = { operation: "scan" | "replace"; scanned: number; total: number; detail?: ProgressDetail };
type PickerRequest = {
  /** Variables not to offer. The list itself is read live, so a refresh reaches an open picker. */
  exclude?: string[];
  mode: "single" | "multi";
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
  const [isLoading, setIsLoading] = useState(false);
  const [keepVar, setKeepVar] = useState<PluginVariable | null>(null);
  const [mergeVars, setMergeVars] = useState<PluginVariable[]>([]);
  const [previewCounts, setPreviewCounts] = useState<PreviewReport | null>(null);
  const [summary, setSummary] = useState<MergeSummary | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  // Anything that stopped before the file changed (a failed check, a refused merge) is
  // shown here, on the form, with the user's choices intact.
  const [inlineError, setInlineError] = useState<InlineError | null>(null);
  // A neutral note about the form itself, such as a chosen variable that has gone.
  const [notice, setNotice] = useState<string | null>(null);
  const [picker, setPicker] = useState<PickerRequest | null>(null);
  const [cancelRequested, setCancelRequested] = useState(false);
  // B-06: the file changed in a way that can change the counts since they were checked.
  const [previewStale, setPreviewStale] = useState(false);
  // Variable lists received, and how many had arrived when the result screen opened.
  const loads = useRef(0);
  const summaryLoads = useRef(0);
  // The choices a running merge was started with, for its result screen.
  const merging = useRef<{ keep: PluginVariable; sources: PluginVariable[] } | null>(null);
  // Latest list, for handlers created before it arrived.
  const collectionsRef = useRef<PluginCollection[]>([]);
  collectionsRef.current = collections;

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
        setIsLoading(false);
      } else if (msg.type === "scan-complete") {
        setProgress(null);
        setPreviewCounts(msg.report);
        setPreviewStale(false);
        setIsLoading(false);
      } else if (msg.type === "merge-complete") {
        setProgress(null);
        setIsLoading(false);
        summaryLoads.current = loads.current;
        if (merging.current) setSummary({ ...merging.current, result: msg.result });
        if (msg.recordId) postToMain({ type: "result-seen", id: msg.recordId });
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
        setIsLoading(false);
        const empty = { outcome: "incomplete" as const, replacedCount: 0, replacedPerVariable: {}, deletedCount: 0, deletedIds: [], issues: [] };
        if (merging.current) setSummary({ ...merging.current, result: empty, failure: msg.message });
      } else if (msg.type === "merge-refused") {
        setProgress(null);
        setIsLoading(false);
        setPreviewCounts(null);
        setInlineError({ title: "Couldn’t merge", message: msg.message });
      } else if (msg.type === "scan-failed") {
        setProgress(null);
        setIsLoading(false);
        setInlineError({ title: "Couldn’t check references", message: msg.message });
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

  function chooseKeep(v: PluginVariable | null) {
    setKeepVar(v);
    setMergeVars([]);
    setPreviewCounts(null);
  }

  function updateMerge(vars: PluginVariable[]) {
    setMergeVars(vars);
    setPreviewCounts(null);
  }

  function preview() {
    setIsLoading(true);
    setInlineError(null);
    setNotice(null);
    setCancelRequested(false);
    // Switch to the progress screen on the click, before main sends its first update.
    setProgress({ operation: "scan", scanned: 0, total: 0 });
    postToMain({ type: "scan-references", keepId: keepVar!.id, sourceIds: mergeVars.map((v) => v.id) });
  }

  async function merge() {
    if (!previewCounts || !keepVar) return;
    // B-03: every merge deletes its sources, so every merge is confirmed.
    const confirmed = await showConfirmation({ ...mergeConfirmation(keepVar, mergeVars, previewCounts), confirmText: "Merge", cancelText: "Cancel", destructive: true });
    if (!confirmed) return;
    setIsLoading(true);
    setInlineError(null);
    setNotice(null);
    merging.current = { keep: keepVar, sources: mergeVars };
    setProgress({ operation: "replace", scanned: 0, total: 0 });
    postToMain({ type: "execute-merge", keepId: keepVar.id, mergeIds: mergeVars.map((v) => v.id) });
  }

  function openKeepPicker() {
    setPicker({ mode: "single", onSelect: (v) => chooseKeep(v[0]) });
  }

  function openMergePicker() {
    if (!keepVar) return;
    setPicker({
      exclude: [keepVar.id, ...mergeVars.map((v) => v.id)],
      mode: "multi",
      typeFilter: keepVar.resolvedType,
      onSelect: (vars) => updateMerge([...mergeVars, ...vars]),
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

  let body: ComponentChildren;
  if (progress) {
    body = (
      <ProgressView
        progress={progress}
        cancelRequested={cancelRequested}
        onCancel={
          progress.operation === "scan"
            ? () => {
                setCancelRequested(true);
                postToMain({ type: "cancel-scan" });
              }
            : undefined
        }
      />
    );
  } else if (summary) {
    body = <ResultsView summary={summary} undone={undone} onBack={backToMerge} onReset={resetAndRefresh} onSelectNode={selectNode} />;
  } else if (!collections.some((c) => c.variables.length > 0)) {
    body = (
      <div class={styles.centered}>
        <Text align="center">
          <Muted>No variables found in this file.</Muted>
        </Text>
        <Text align="center">
          <Muted>Create some variables in Figma, then reopen this plugin.</Muted>
        </Text>
      </div>
    );
  } else {
    body = (
      <div class={isLoading ? styles.loading : undefined}>
        <Stack space="small">
          {inlineError && <DangerBox title={inlineError.title} message={inlineError.message} onDismiss={() => setInlineError(null)} />}
          {notice && (
            <Banner icon={<IconInfo16 />}>
              {notice}
            </Banner>
          )}

          <Section label="Keep this variable">
            {keepVar ? (
              <div class={styles.selected}>
                {/* Library Text trims to cap height, so stacked lines need Stack spacing. */}
                <div class={styles.selectedInfo}>
                  <Stack space="extraSmall">
                    <Text>
                      <span class={styles.truncate} title={keepVar.name}>
                        <Bold>{keepVar.name}</Bold>
                      </span>
                    </Text>
                    <Text>
                      <Muted>{keepVar.collectionName}</Muted>
                    </Text>
                  </Stack>
                </div>
                <IconButton onClick={() => chooseKeep(null)} aria-label="Clear">
                  <IconClose16 />
                </IconButton>
              </div>
            ) : (
              <Button secondary fullWidth onClick={openKeepPicker}>
                Select a variable to keep…
              </Button>
            )}
          </Section>

          {keepVar && (
            <Section label="Merge these into it">
              {mergeVars.length > 0 && (
                <div class={styles.chips}>
                  {mergeVars.map((v) => (
                    <span key={v.id} class={styles.chip}>
                      {v.name}
                      <button
                        class={styles.chipRemove}
                        aria-label={`Remove ${v.name}`}
                        onClick={() => updateMerge(mergeVars.filter((m) => m.id !== v.id))}
                      >
                        <IconClose16 />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <Button secondary fullWidth onClick={openMergePicker}>
                {mergeVars.length ? "+ Add more…" : "Select variables to merge…"}
              </Button>
            </Section>
          )}

          {previewCounts && mergeVars.length > 0 && <PreviewTable vars={mergeVars} report={previewCounts} />}
          {previewCounts && previewStale && (
            <Banner icon={<IconInfo16 />}>
              <Bold>The file changed after this check.</Bold>
              {" Check references again for current counts before merging."}
            </Banner>
          )}
          {previewCounts && <PublishedNotice vars={mergeVars} report={previewCounts} />}
          {previewCounts && blockers.length > 0 && (
            <Stack space="small">
              <Banner icon={<IconWarning16 />} variant="warning">
                <Bold>{`Merge is off: ${plural(blockers.length, "problem")} would stop it.`}</Bold>
                {" Fix them in Figma and check again, or remove the sources they belong to."}
              </Banner>
              <IssueList
                issues={blockers}
                groups={groupIssuesBySource(blockers, mergeVars)}
                copyHeading={`Variable Change-o-Matic: problems that stop merging ${mergeVars.map((v) => v.name).join(", ")} into ${keepVar?.name}`}
                onSelectNode={selectNode}
              />
            </Stack>
          )}

          {keepVar && mergeVars.length > 0 && (
            <Columns space="extraSmall">
              <Button secondary fullWidth onClick={preview}>
                Preview
              </Button>
              <Button danger fullWidth disabled={!previewCounts || previewStale || blockers.length > 0} onClick={merge}>
                Merge
              </Button>
            </Columns>
          )}
        </Stack>
      </div>
    );
  }

  return (
    <Fragment>
      <Container space="medium">
        <VerticalSpace space="medium" />
        {body}
        <VerticalSpace space="medium" />
      </Container>
      {picker && (
        <Picker
          collections={collections.map((c) => ({ ...c, variables: c.variables.filter((v) => !picker.exclude?.includes(v.id)) }))}
          mode={picker.mode}
          typeFilter={picker.typeFilter}
          onSelect={(vars) => {
            setPicker(null);
            picker.onSelect(vars);
          }}
          onClose={() => setPicker(null)}
        />
      )}
    </Fragment>
  );
}

function Section({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <Stack space="extraSmall">
      <Text>
        <Muted>
          <Bold>{label}</Bold>
        </Muted>
      </Text>
      {children}
    </Stack>
  );
}

function PreviewTable({ vars, report }: { vars: PluginVariable[]; report: PreviewReport }) {
  const totals = { nodes: 0, styles: 0, aliases: 0 };
  const rows = vars.map((v) => {
    const source = report.sources[v.id] ?? { nodes: 0, styles: 0, aliases: 0, blockers: [] };
    totals.nodes += source.nodes;
    totals.styles += source.styles;
    totals.aliases += source.aliases;
    const blocked = source.blockers.length ? ` · ${source.blockers.length.toLocaleString()} can’t be merged` : "";
    return <PreviewRow key={v.id} name={v.name} count={breakdown(source) + blocked} warn={source.blockers.length > 0} />;
  });
  return (
    <div class={styles.preview}>
      <Stack space="extraSmall">
        {rows}
        <div class={styles.previewTotal}>
          <Bold>
            <PreviewRow name="Will be rewritten" count={breakdown(totals)} />
          </Bold>
        </div>
      </Stack>
    </div>
  );
}

const names = (vars: PluginVariable[], ids: string[]) => vars.filter((v) => ids.includes(v.id)).map((v) => v.name).join(", ");

/** B-08: deleting a published variable breaks other files once the library update is published. */
function PublishedNotice({ vars, report }: { vars: PluginVariable[]; report: PreviewReport }) {
  const { published, unknown } = publishedSources(report);
  if (!published.length && !unknown.length) return null;
  return (
    <Banner icon={<IconWarning16 />} variant="warning">
      {published.length > 0 && (
        <Fragment>
          <Bold>{`Published: ${names(vars, published)}.`}</Bold>
          {` Merging deletes ${published.length === 1 ? "it" : "them"}. Files that use ${published.length === 1 ? "it" : "them"} from this library lose ${published.length === 1 ? "it" : "them"} once you publish the update, and this plugin can’t check those files.`}
        </Fragment>
      )}
      {unknown.length > 0 && ` Couldn’t check whether ${names(vars, unknown)} ${unknown.length === 1 ? "is" : "are"} published.`}
    </Banner>
  );
}

/** "21 references (18 layers, 2 styles, 1 alias)": what the merge will rewrite. */
function breakdown({ nodes, styles: styleCount, aliases }: { nodes: number; styles: number; aliases: number }): string {
  return `${plural(nodes + styleCount + aliases, "reference")} (${plural(nodes, "layer")}, ${plural(styleCount, "style")}, ${plural(aliases, "alias", "aliases")})`;
}

/** Name truncates; the count never wraps. */
function PreviewRow({ name, count, warn }: { name: string; count: string; warn?: boolean }) {
  return (
    <Text>
      <span class={styles.previewRow}>
        <span class={styles.previewName} title={name}>
          {name}
        </span>
        <span class={warn ? `${styles.previewCount} ${styles.previewCountWarn}` : styles.previewCount}>{count}</span>
      </span>
    </Text>
  );
}

const count = (n: number) => n.toLocaleString();

/**
 * Progress arrives many times a second. Every line keeps one height and one place
 * whatever it says, so nothing jumps and Cancel stays under the pointer.
 */
function ProgressView({
  progress,
  cancelRequested,
  onCancel,
}: {
  progress: Progress;
  cancelRequested: boolean;
  onCancel?: () => void;
}) {
  const { detail, scanned, total } = progress;
  const title = progress.operation === "scan" ? "Finding references" : "Merging variables";
  // Merge sends no layer counts when it reuses Preview's results, only while it walks the file.
  let copy = progress.operation === "scan" ? "Starting…" : "Replacing references, then checking the whole file…";
  let where = "";
  let fraction = 0;
  if (detail?.phase === "collecting") {
    copy = `Gathering layers · page ${detail.pageIndex + 1} of ${detail.pageCount}` + (total ? ` · ${count(total)} so far` : "");
    where = detail.pageName;
    // Gathering is the quick first pass; give it the first tenth of the bar.
    fraction = (detail.pageIndex / Math.max(detail.pageCount, 1)) * 0.1;
  } else if (detail?.phase === "inspecting" && total > 0) {
    const percent = Math.round((scanned / total) * 100);
    copy = `Checking ${count(scanned)} of ${count(total)} layers · ${percent}%`;
    where = detail.pageCount > 1 ? `${detail.pageName} · page ${detail.pageIndex + 1} of ${detail.pageCount}` : detail.pageName;
    fraction = 0.1 + (scanned / total) * 0.9;
  }
  return (
    <div class={styles.progress}>
      <LoadingIndicator />
      <Text align="center">
        <Bold>{title}</Bold>
      </Text>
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
      <div class={styles.progressLine}>
        <Muted>{copy}</Muted>
      </div>
      <div class={styles.progressLine} title={where}>
        <Muted>{where}</Muted>
      </div>
      {onCancel && (
        <Button secondary disabled={cancelRequested} onClick={onCancel}>
          {cancelRequested ? "Canceling…" : "Cancel"}
        </Button>
      )}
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
