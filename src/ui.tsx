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
import type { Issue } from "./issues";
import { Picker } from "./ui/picker";
import { showConfirmation } from "./ui/confirmation-dialog";
import { DangerBox } from "./ui/danger-box";
import { ResultsView, type MergeSummary } from "./ui/results";
import { reconcileSelection } from "./ui/selection";
import styles from "./ui/styles.css";

type Counts = { nodeBindings: Record<string, number>; styleBindings: Record<string, number>; variableAliases: Record<string, number>; unreadable: Issue[] };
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

const plural = (n: number, word: string) => `${n} ${word}${n !== 1 ? "s" : ""}`;
const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);

function Plugin() {
  const [collections, setCollections] = useState<PluginCollection[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [keepVar, setKeepVar] = useState<PluginVariable | null>(null);
  const [mergeVars, setMergeVars] = useState<PluginVariable[]>([]);
  const [previewCounts, setPreviewCounts] = useState<Counts | null>(null);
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
        setPreviewCounts({ nodeBindings: msg.nodeBindings, styleBindings: msg.styleBindings, variableAliases: msg.variableAliases, unreadable: msg.unreadable });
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
    postToMain({ type: "scan-references", variableIds: mergeVars.map((v) => v.id) });
  }

  async function merge() {
    if (!previewCounts || !keepVar) return;
    const totalRefs = sum(previewCounts.nodeBindings) + sum(previewCounts.styleBindings) + sum(previewCounts.variableAliases);
    const needsConfirmation = totalRefs > 10 || mergeVars.length > 1;
    if (needsConfirmation) {
      const confirmed = await showConfirmation({
        title: "Confirm Merge",
        message: `This will replace ${plural(totalRefs, "reference")} across ${plural(mergeVars.length, "variable")}. Source variables are deleted only after verification. Continue?`,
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

          {previewCounts && mergeVars.length > 0 && <PreviewTable vars={mergeVars} counts={previewCounts} />}
          {previewCounts && previewCounts.unreadable.length > 0 && <UnreadableList locations={previewCounts.unreadable} />}

          {keepVar && mergeVars.length > 0 && (
            <Columns space="extraSmall">
              <Button secondary fullWidth onClick={preview}>
                Preview
              </Button>
              <Button danger fullWidth disabled={!previewCounts || previewCounts.unreadable.length > 0} onClick={merge}>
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

function PreviewTable({ vars, counts }: { vars: PluginVariable[]; counts: Counts }) {
  let totalNodes = 0;
  let totalStyles = 0;
  let totalAliases = 0;
  const rows = vars.map((v) => {
    const nodes = counts.nodeBindings[v.id] || 0;
    const stylesCount = counts.styleBindings[v.id] || 0;
    const aliases = counts.variableAliases[v.id] || 0;
    totalNodes += nodes;
    totalStyles += stylesCount;
    totalAliases += aliases;
    const total = nodes + stylesCount + aliases;
    return (
      <PreviewRow
        key={v.id}
        name={v.name}
        count={`${total} ref${total !== 1 ? "s" : ""} (${nodes} nodes, ${stylesCount} styles, ${aliases} aliases)`}
      />
    );
  });
  const grand = totalNodes + totalStyles + totalAliases;
  return (
    <div class={styles.preview}>
      <Stack space="extraSmall">
        {rows}
        <div class={styles.previewTotal}>
          <Bold>
            <PreviewRow name="Total" count={`${grand} refs (${totalNodes} nodes, ${totalStyles} styles, ${totalAliases} aliases)`} />
          </Bold>
        </div>
      </Stack>
    </div>
  );
}

/**
 * Layers Figma refused to read. Any of them could use a source variable, so merging
 * is blocked until they are fixed; list enough to find them.
 */
function UnreadableList({ locations: issues }: { locations: Issue[] }) {
  const locations = issues.map((issue) => `${issue.location}: ${issue.detail ?? ""}`);
  const shown = locations.slice(0, 5);
  return (
    <Banner icon={<IconWarning16 />} variant="warning">
      <Bold>{`${plural(locations.length, "layer")} couldn’t be read.`}</Bold>
      {" They may use these variables, so Merge is off until they’re fixed in Figma, usually by resolving errors in their component set."}
      <ul class={styles.unreadable}>
        {shown.map((l, i) => (
          <li key={i} title={l}>
            {l}
          </li>
        ))}
        {locations.length > shown.length && <li>{`…and ${locations.length - shown.length} more`}</li>}
      </ul>
    </Banner>
  );
}

/** Name truncates; the count never wraps. */
function PreviewRow({ name, count }: { name: string; count: string }) {
  return (
    <Text>
      <span class={styles.previewRow}>
        <span class={styles.previewName} title={name}>
          {name}
        </span>
        <span class={styles.previewCount}>{count}</span>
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
