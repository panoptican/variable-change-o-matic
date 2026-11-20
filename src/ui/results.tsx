import { Fragment, h } from "preact";
import { Banner, Bold, Button, Columns, IconCheck16, IconInfo16, IconWarning16, Muted, Stack, Text } from "@create-figma-plugin/ui";
import type { MergeResult } from "../replace";
import { DangerBox } from "./danger-box";
import { IssueList } from "./issue-list";
import styles from "./styles.css";

type Named = { id: string; name: string };

/** What was merged and how it ended. Names are captured at merge time; sources may be gone since. */
export interface MergeSummary {
  keep: Named;
  sources: Named[];
  result: MergeResult;
  /** Set when the merge threw partway, so its counts are unknown. */
  failure?: string;
  /** B-09: set when this is a saved result from an earlier session that the window never showed. */
  recorded?: { at: string; issueCount: number };
}

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n !== 1 ? "s" : ""}`;

/**
 * Three outcomes, three looks: a complete merge is a success banner; a safe stop, which
 * changed nothing, is a warning; an incomplete merge, which changed some references, is danger.
 */
export function ResultsView({
  summary,
  undone = [],
  onBack,
  onReset,
  onSelectNode,
}: {
  summary: MergeSummary;
  /** B-06: names of deleted sources that are back in the file, as after an Undo. */
  undone?: string[];
  /** Back to the form with the same choices, to retry after fixing the file. */
  onBack: () => void;
  onReset: () => void;
  onSelectNode: (nodeId: string) => void;
}) {
  const { keep, sources, result, failure, recorded } = summary;
  const earlier = (
    <Fragment>
      {recorded && (
        <Text>
          <Muted>{`From the last merge in this file, ${new Date(recorded.at).toLocaleString()}. The plugin closed before showing it.`}</Muted>
        </Text>
      )}
      {undone.length > 0 && (
        <Banner icon={<IconInfo16 />}>
          <Bold>{`${undone.join(", ")} ${undone.length === 1 ? "is" : "are"} back in the file.`}</Bold>
          {" The merge was undone in Figma, so this result no longer matches the file."}
        </Banner>
      )}
    </Fragment>
  );
  const kept = sources.length - result.deletedCount;
  const copyHeading = `Variable Change-o-Matic: merging ${sources.map((s) => s.name).join(", ")} into ${keep.name}`;

  if (result.outcome === "complete" && !failure) {
    return (
      <Stack space="small">
        {earlier}
        <Banner icon={<IconCheck16 />} variant="success">
          <Bold>{`Merged ${plural(result.deletedCount, "variable")} into ${keep.name}`}</Bold>
          {` ${plural(result.replacedCount, "reference")} now use it.`}
        </Banner>
        <SourceCounts sources={sources} result={result} />
        <Button secondary fullWidth onClick={onReset}>
          Start another merge
        </Button>
      </Stack>
    );
  }

  let banner;
  if (failure) {
    banner = (
      <DangerBox
        title="Merge stopped unexpectedly"
        message={`${failure}. Some references may already use ${keep.name}. Source variables were kept. Press Undo (⌘Z) in Figma to take back any rewrites.`}
      />
    );
  } else if (result.outcome === "stopped") {
    banner = (
      <Banner icon={<IconWarning16 />} variant="warning">
        <Bold>Merge stopped. Nothing changed.</Bold>
        {` The merge found something it can’t handle safely, so it stopped before rewriting anything. All ${plural(sources.length, "source variable")} are kept.`}
      </Banner>
    );
  } else {
    banner = (
      <DangerBox
        title="Merge incomplete"
        message={`${plural(result.replacedCount, "reference")} now use ${keep.name}, but the merge couldn’t finish, so ${kept === sources.length ? "every source variable was" : `${plural(kept, "source variable")} were`} kept. Press Undo (⌘Z) in Figma to take back the rewrites, or fix the problems below and merge again.`}
      />
    );
  }

  return (
    <Stack space="small">
      {earlier}
      {banner}
      {result.outcome === "incomplete" && !failure && <SourceCounts sources={sources} result={result} />}
      {result.issues.length > 0 && <IssueList issues={result.issues} copyHeading={copyHeading} onSelectNode={onSelectNode} />}
      {recorded && recorded.issueCount > result.issues.length && (
        <Text>
          <Muted>{`Only the first ${result.issues.length} of ${recorded.issueCount.toLocaleString()} problems were saved with this result.`}</Muted>
        </Text>
      )}
      <Columns space="extraSmall">
        <Button fullWidth onClick={onBack}>
          Back to merge
        </Button>
        <Button secondary fullWidth onClick={onReset}>
          Start over
        </Button>
      </Columns>
    </Stack>
  );
}

/** One row per source: how many of its references moved, and whether it was deleted. */
function SourceCounts({ sources, result }: { sources: Named[]; result: MergeResult }) {
  const deleted = new Set(result.deletedIds);
  return (
    <div class={styles.sourceCounts}>
      {sources.map((source) => (
        <div key={source.id} class={styles.sourceCountRow}>
          <span class={styles.sourceCountName} title={source.name}>
            {source.name}
          </span>
          <span class={styles.sourceCountValue}>
            {`${plural(result.replacedPerVariable[source.id] ?? 0, "reference")} moved · ${deleted.has(source.id) ? "deleted" : "kept"}`}
          </span>
        </div>
      ))}
    </div>
  );
}
