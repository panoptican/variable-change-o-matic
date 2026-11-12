import "!./ui/confirmation-dialog.css";
import { Component, Fragment, h } from "preact";
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import {
  Banner,
  Bold,
  Button,
  Columns,
  Container,
  IconButton,
  IconCheck16,
  IconClose16,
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
import { Picker } from "./ui/picker";
import { showConfirmation } from "./ui/confirmation-dialog";
import styles from "./ui/styles.css";

type Counts = { nodeBindings: Record<string, number>; styleBindings: Record<string, number>; variableAliases: Record<string, number> };
type MergeResult = { replacedCount: number; deletedCount: number; warnings: string[] };
type Progress = { operation: string; scanned: number; total: number };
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
  const [result, setResult] = useState<MergeResult | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  // Recoverable error (e.g. a failed scan), shown inline above the form until dismissed or retried.
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [executionError, setExecutionError] = useState<string | null>(null);
  const [picker, setPicker] = useState<PickerRequest | null>(null);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      const msg = event.data.pluginMessage as MessageToUI;
      if (!msg) return;
      if (msg.type === "variables-loaded") {
        setCollections(msg.collections);
      } else if (msg.type === "progress-update") {
        setProgress({ operation: msg.operation, scanned: msg.scanned, total: msg.total });
      } else if (msg.type === "scan-complete") {
        setProgress(null);
        setPreviewCounts({ nodeBindings: msg.nodeBindings, styleBindings: msg.styleBindings, variableAliases: msg.variableAliases });
        setIsLoading(false);
      } else if (msg.type === "replace-complete") {
        setProgress(null);
        setResult({ replacedCount: msg.replacedCount, deletedCount: msg.deletedCount, warnings: msg.warnings });
        setIsLoading(false);
      } else if (msg.type === "error") {
        setProgress(null);
        setIsLoading(false);
        setInlineError(msg.message);
      } else if (msg.type === "execution-error") {
        setProgress(null);
        setIsLoading(false);
        setExecutionError(msg.message);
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
    setResult(null);
    setExecutionError(null);
    postToMain({ type: "refresh-variables" });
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
    body = <ProgressView progress={progress} />;
  } else if (executionError) {
    body = (
      <Stack space="small">
        <DangerBox title="Execution Error" message={executionError} />
        <Button secondary fullWidth onClick={resetAndRefresh}>
          Refresh Variables
        </Button>
      </Stack>
    );
  } else if (!collections.some((c) => c.variables.length > 0) && !result) {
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
  } else if (result) {
    body = <ResultsView result={result} onReset={resetAndRefresh} />;
  } else {
    body = (
      <div class={isLoading ? styles.loading : undefined}>
        <Stack space="small">
          {inlineError && (
            <DangerBox title="Couldn’t check references" message={inlineError} onDismiss={() => setInlineError(null)} />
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

          {keepVar && mergeVars.length > 0 && (
            <Columns space="extraSmall">
              <Button secondary fullWidth onClick={preview}>
                Preview
              </Button>
              <Button danger fullWidth disabled={!previewCounts} onClick={merge}>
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

function DangerBox({ title, message, onDismiss }: { title: string; message: string; onDismiss?: () => void }) {
  return (
    <div class={styles.danger} role="alert">
      <span class={styles.dangerIcon}>
        <IconWarning16 />
      </span>
      <div class={styles.dangerBody}>
        <Stack space="extraSmall">
          <Text>
            <Bold>
              <span class={styles.dangerTitle}>{title}</span>
            </Bold>
          </Text>
          <Text>{message}</Text>
        </Stack>
      </div>
      {onDismiss && (
        <IconButton onClick={onDismiss} aria-label="Dismiss error">
          <IconClose16 />
        </IconButton>
      )}
    </div>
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

function ResultsView({ result, onReset }: { result: MergeResult; onReset: () => void }) {
  const hasWarnings = result.warnings.length > 0;
  return (
    <Stack space="small">
      <Banner icon={hasWarnings ? <IconWarning16 /> : <IconCheck16 />} variant={hasWarnings ? "warning" : "success"}>
        <Bold>{hasWarnings ? "Merge needs attention" : "Merge Complete"}</Bold>
        {` Replaced ${plural(result.replacedCount, "reference")}. Deleted ${plural(result.deletedCount, "variable")}.`}
      </Banner>
      {result.warnings.map((w, i) => (
        <Banner key={i} icon={<IconWarning16 />} variant="warning">
          {w}
        </Banner>
      ))}
      <Button secondary fullWidth onClick={onReset}>
        Start new merge
      </Button>
    </Stack>
  );
}

function ProgressView({ progress }: { progress: Progress }) {
  const verb = progress.operation === "scan" ? "Scanning" : "Replacing";
  const message =
    progress.total > 0
      ? `${verb} nodes… ${progress.scanned}/${progress.total} (${Math.round((progress.scanned / progress.total) * 100)}%)`
      : `${verb} nodes…`;
  return (
    <div class={styles.centered}>
      <LoadingIndicator />
      <Text align="center" numeric>
        <Muted>{message}</Muted>
      </Text>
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
