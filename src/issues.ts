/**
 * Something the preview or the merge wants the user to see, one per place in the file.
 * Shared by the main thread, which finds them, and the window, which groups and links them.
 */
export type IssueKind =
  /** A reference in a form the merge can't rewrite safely yet. Stops the merge. */
  | 'unsupported'
  /** A layer Figma wouldn't read, which may hide a reference. Stops the merge. */
  | 'unreadable'
  /** A use the keep variable's scopes don't allow. Stops the merge. */
  | 'scope'
  /** A text layer whose fonts couldn't be loaded for rewriting. Stops the merge. */
  | 'font'
  /** A rewrite that failed or couldn't be verified. */
  | 'rewrite'
  /** A reference to a source still found by the final check. */
  | 'remaining'
  /** A source variable that couldn't be deleted. */
  | 'delete'
  /** The final check itself, or the merge as a whole, failed. */
  | 'failed';

export interface Issue {
  kind: IssueKind;
  /** Where, in words: `Node "Heading" (1:23).fontSize`, `Variable "a", mode Light`. */
  location: string;
  /** What went wrong at that place, when there is more to say than the group title. */
  detail?: string;
  /** The layer to select when the user clicks the issue. */
  nodeId?: string;
  /** The source variable the issue is about. */
  sourceId?: string;
}

export function issueText(issue: Issue): string {
  return issue.detail ? `${issue.location}: ${issue.detail}` : issue.location;
}

/** An error's own message, without the "Error: " that string templates add. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export interface IssueGroup {
  kind: IssueKind;
  title: string;
  help: string;
  issues: Issue[];
}

const GROUPS: Record<IssueKind, { title: string; help: string }> = {
  unsupported: {
    title: 'Can’t be rewritten safely',
    help: 'These references are in a form the merge can’t rewrite yet, such as mixed text ranges, component properties, prototype actions or composed colors.',
  },
  unreadable: {
    title: 'Layers Figma couldn’t read',
    help: 'Any of these may use a source variable. Fixing them in Figma, often by resolving errors in their component set, lets the merge check them.',
  },
  scope: {
    title: 'Not allowed by the keep variable’s scopes',
    help: 'The keep variable isn’t scoped for these uses. Add the scope to it in Figma, or leave this source out.',
  },
  font: {
    title: 'Fonts that couldn’t be loaded',
    help: 'Text layers can only be rewritten when their fonts are available.',
  },
  rewrite: {
    title: 'Rewrites that failed',
    help: 'These references still point to their source variable.',
  },
  remaining: {
    title: 'Still using a source variable',
    help: 'The final check found these references after the rewrites, so no source variable was deleted.',
  },
  delete: {
    title: 'Couldn’t delete',
    help: 'Remaining source variables were kept.',
  },
  failed: {
    title: 'Couldn’t finish',
    help: 'The merge stopped partway. Source variables were kept.',
  },
};

const ORDER: IssueKind[] = ['scope', 'unsupported', 'unreadable', 'font', 'rewrite', 'remaining', 'delete', 'failed'];

/** One group per kind, in a fixed order, so a repeated problem reads as one line with a count. */
export function groupIssues(issues: Issue[]): IssueGroup[] {
  const byKind = new Map<IssueKind, Issue[]>();
  for (const issue of issues) {
    const list = byKind.get(issue.kind) ?? [];
    list.push(issue);
    byKind.set(issue.kind, list);
  }
  return ORDER.filter((kind) => byKind.has(kind)).map((kind) => ({ kind, ...GROUPS[kind], issues: byKind.get(kind)! }));
}

/** Plain text of every issue, uncapped, for copying out of the window. */
export function issuesAsText(heading: string, issues: Issue[]): string {
  const lines = [heading];
  for (const group of groupIssues(issues)) {
    lines.push('', `${group.title} (${group.issues.length})`);
    for (const issue of group.issues) lines.push(`- ${issueText(issue)}`);
  }
  return lines.join('\n');
}

/** `Node "Heading" (1:23).fontSize` reads as the layer name and the field, for display. */
export function describeLocation(location: string): { name: string; field: string } {
  const node = /^Node "(.*)" \(([^()]*)\)\.?(.*)$/.exec(location);
  if (node) return { name: node[1], field: node[3] };
  return { name: location, field: '' };
}
