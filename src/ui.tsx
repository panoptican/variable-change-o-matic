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
import { blockingIssues, publishedSources, rewriteCount, type PreviewReport } from "./preview";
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
  collections: PluginCollection[];
  mode: "single" | "multi";
  typeFilter?: VariableResolvedType;
  onSelect: (vars: PluginVariable[]) => void;
};

function postToMain(msg: MessageToMain) {
  parent.postMessage({ pluginMessage: msg }, "*");
}

const plural = (n: number, word: string, many = `${word}s`) => `${n.toLocaleString()} ${n === 1 ? word : many}`;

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
        setCollections(msg.collections);
      } else if (msg.type === "progress-update") {
        setProgress({ operation: msg.operation, scanned: msg.scanned, total: msg.total, detail: msg.detail });
      } else if (msg.type === "scan-canceled") {
        setProgress(null);
        setIsLoading(false);
      } else if (msg.type === "scan-complete") {
        setProgress(null);
        setPreviewCounts(msg.report);
        setIsLoading(false);
      } else if (msg.type === "merge-complete") {
        setProgress(null);
        setIsLoading(false);
        if (merging.current) setSummary({ ...merging.current, result: msg.result });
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
    return () => window.removeEventListener("message", onMessage);
  }, []);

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
    setNotice(next.dropped.length ? `${next.dropped.join(", ")} ${next.dropped.length === 1 ? "is" : "are"} no longer in this file, so ${next.dropped.length === 1 ? "it was" : "they were"} removed.` : null);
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
    // B-17: the number the merge will actually rewrite.
    const totalRefs = rewriteCount(previewCounts);
    const needsConfirmation = totalRefs > 10 || mergeVars.length > 1;
    if (needsConfirmation) {
      const confirmed = await showConfirmation({
        title: "Confirm Merge",
        message: `This will replace ${plural(totalRefs, "reference")} across ${plural(mergeVars.length, "variable")}. Source variables are deleted only after verification.${publishedWarning(mergeVars, previewCounts)} Continue?`,
        confirmText: "Merge",
        cancelText: "Cancel",
        destructive: true,
      });
      if (!confirmed) return;
    }
    setIsLoading(true);
    setInlineError(null);
    setNotice(null);
    merging.current = { keep: keepVar, sources: mergeVars };
    setProgress({ operation: "replace", scanned: 0, total: 0 });
    postToMain({ type: "execute-merge", keepId: keepVar.id, mergeIds: mergeVars.map((v) => v.id) });
  }

  function openKeepPicker() {
    setPicker({ collections, mode: "single", onSelect: (v) => chooseKeep(v[0]) });
  }

  function openMergePicker() {
    if (!keepVar) return;
    const exclude = new Set([keepVar.id, ...mergeVars.map((v) => v.id)]);
    setPicker({
      collections: collections.map((c) => ({ ...c, variables: c.variables.filter((v) => !exclude.has(v.id)) })),
      mode: "multi",
      typeFilter: keepVar.resolvedType,
      onSelect: (vars) => updateMerge([...mergeVars, ...vars]),
    });
  }

  // B-05: anything that would stop the merge turns Merge off before the user confirms.
  const blockers = previewCounts ? blockingIssues(previewCounts) : [];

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
    body = <ResultsView summary={summary} onBack={backToMerge} onReset={resetAndRefresh} onSelectNode={selectNode} />;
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
              <Button danger fullWidth disabled={!previewCounts || blockers.length > 0} onClick={merge}>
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
          collections={picker.collections}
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

/** B-08: a sentence for the confirmation when any source is published, else empty. */
function publishedWarning(vars: PluginVariable[], report: PreviewReport): string {
  const { published } = publishedSources(report);
  if (!published.length) return "";
  return ` ${names(vars, published)} ${published.length === 1 ? "is" : "are"} published from this file’s library; files that use ${published.length === 1 ? "it" : "them"} will lose ${published.length === 1 ? "it" : "them"} once you publish the update.`;
}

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
