import { h } from "preact";
import { useState } from "preact/hooks";
import { Bold, Button, Muted, Text } from "@create-figma-plugin/ui";
import { describeLocation, groupIssues, issuesAsText, issueText, type Issue, type IssueGroup } from "../issues";
import { copyText } from "./clipboard";
import styles from "./styles.css";

/** Rows shown per group before "Show more", and the most a group ever draws. */
const FIRST = 5;
const MOST = 100;

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n !== 1 ? "s" : ""}`;

/**
 * Issues grouped by kind, a few rows per group, each row selecting its layer in Figma.
 * "Copy all" copies every issue, including rows the window doesn't draw.
 */
export function IssueList({
  issues,
  groups = groupIssues(issues),
  copyHeading,
  onSelectNode,
}: {
  issues: Issue[];
  /** How to group them on screen; by kind unless given. Copied text is always by kind. */
  groups?: IssueGroup[];
  /** The first line of the copied text, saying what the list is about. */
  copyHeading: string;
  onSelectNode: (nodeId: string) => void;
}) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  function copy() {
    setCopyState(copyText(issuesAsText(copyHeading, issues)) ? "copied" : "failed");
    setTimeout(() => setCopyState("idle"), 2000);
  }
  return (
    <div class={styles.issues}>
      <div class={styles.issuesHeader}>
        <Text>
          <Bold>{plural(issues.length, "problem")}</Bold>
        </Text>
        <Button secondary onClick={copy}>
          {copyState === "copied" ? "Copied" : copyState === "failed" ? "Couldn’t copy" : "Copy all"}
        </Button>
      </div>
      {groups.map((group) => (
        <IssueGroupView key={group.key} group={group} onSelectNode={onSelectNode} />
      ))}
    </div>
  );
}

function IssueGroupView({ group, onSelectNode }: { group: IssueGroup; onSelectNode: (nodeId: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  const shown = group.issues.slice(0, expanded ? MOST : FIRST);
  const hidden = group.issues.length - shown.length;
  return (
    <section class={styles.issueGroup}>
      <Text>
        <Bold>{group.title}</Bold>
        <span class={styles.issueCount}>{group.issues.length.toLocaleString()}</span>
      </Text>
      <div class={styles.issueHelp}>{group.help}</div>
      <ul class={styles.issueItems}>
        {shown.map((issue, index) => (
          <li key={index}>
            <IssueRow issue={issue} onSelectNode={onSelectNode} />
          </li>
        ))}
      </ul>
      {hidden > 0 &&
        (expanded ? (
          <div class={styles.issueHelp}>{`…and ${hidden.toLocaleString()} more. Copy all to see every one.`}</div>
        ) : (
          <button class={styles.linkButton} onClick={() => setExpanded(true)}>
            {`Show ${Math.min(hidden, MOST - FIRST).toLocaleString()} more`}
          </button>
        ))}
    </section>
  );
}

function IssueRow({ issue, onSelectNode }: { issue: Issue; onSelectNode: (nodeId: string) => void }) {
  const { name, field } = describeLocation(issue.location);
  const label = (
    <span class={styles.issueLabel}>
      <span class={styles.issueName}>{name}</span>
      {field && <Muted>{` · ${field}`}</Muted>}
    </span>
  );
  return (
    <div class={styles.issueRow} title={issueText(issue)}>
      {issue.nodeId ? (
        <button class={styles.issueLink} title={`Select ${name} in Figma`} onClick={() => onSelectNode(issue.nodeId!)}>
          {label}
        </button>
      ) : (
        label
      )}
      {issue.detail && <span class={styles.issueDetail}>{issue.detail}</span>}
    </div>
  );
}
