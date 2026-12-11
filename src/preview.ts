import type { CancelToken, ProgressCallback } from './traverse';
import { inspectNodes, unsupportedIssue, type NodeInspection } from './scan';
import { aliasReferences, styleReferences, type VariableReference } from './references';
import { errorMessage, type Issue } from './issues';
import { scopeIssues } from './scopes';

/** What merging one source will do: the references it will rewrite, and what would stop it. */
export interface SourcePreview {
  /** Layer, style and variable-alias references the merge will write itself. */
  nodes: number;
  styles: number;
  aliases: number;
  /** References the merge can't rewrite safely, or uses the keep variable isn't scoped for. Any one stops the merge. */
  blockers: Issue[];
  /**
   * B-08: whether the source is published from this file's library, so deleting it breaks
   * files that use it once the update is published. Null when Figma couldn't say.
   */
  published: boolean | null;
}

export interface PreviewReport {
  sources: Record<string, SourcePreview>;
  /** Layers Figma wouldn't read. Any of them may use a source, so they stop the merge too. */
  unreadable: Issue[];
}

/**
 * Count what a merge of `sourceIds` into the keep variable would rewrite, using the same
 * references the merge uses. Inherited bindings (updated through their style or main
 * component) and aliases held by other sources (deleted, not rewritten) are not counted.
 */
export async function previewMerge(
  keepId: string,
  sourceIds: string[],
  onProgress?: ProgressCallback,
  cancel?: CancelToken,
): Promise<{ report: PreviewReport; inspection: NodeInspection }> {
  const keep = await figma.variables.getVariableByIdAsync(keepId);
  if (!keep) throw new Error('The variable to keep is no longer in this file. Choose it again.');
  const sourceSet = new Set(sourceIds);
  const sources: Record<string, SourcePreview> = {};
  for (const id of sourceSet) sources[id] = { nodes: 0, styles: 0, aliases: 0, blockers: [], published: await isPublished(id) };
  const inspection = await inspectNodes(onProgress, cancel);
  const tally = (refs: VariableReference[], field: 'nodes' | 'styles' | 'aliases') => {
    const own = refs.filter(ref => sources[ref.id]);
    for (const ref of own) {
      const source = sources[ref.id];
      if (!ref.replace) source.blockers.push(unsupportedIssue(ref));
      else if (!inspection.inherited.has(ref)) source[field]++;
    }
    for (const issue of scopeIssues(keep, own)) sources[issue.sourceId!].blockers.push(issue);
  };
  tally([...inspection.refs, ...inspection.instanceRefs], 'nodes');
  const [styles, aliases] = await Promise.all([styleReferences(), aliasReferences(sourceSet)]);
  tally(styles, 'styles');
  tally(aliases, 'aliases');
  return { report: { sources, unreadable: inspection.unreadable }, inspection };
}

/** Published from this file, whether or not the latest changes are (B-08). */
async function isPublished(id: string): Promise<boolean | null> {
  try {
    const variable = await figma.variables.getVariableByIdAsync(id);
    if (!variable) return null;
    return (await variable.getPublishStatusAsync()) !== 'UNPUBLISHED';
  } catch (error) {
    console.warn(`Could not read the publish status of ${id}: ${errorMessage(error)}`);
    return null;
  }
}

/** Sources published from this file's library, and any whose status Figma couldn't give. */
export function publishedSources(report: PreviewReport): { published: string[]; unknown: string[] } {
  const entries = Object.entries(report.sources);
  return {
    published: entries.filter(([, source]) => source.published === true).map(([id]) => id),
    unknown: entries.filter(([, source]) => source.published === null).map(([id]) => id),
  };
}

/** References a merge will rewrite, across all sources. */
export function rewriteCount(report: PreviewReport): number {
  return Object.values(report.sources).reduce((total, source) => total + source.nodes + source.styles + source.aliases, 0);
}

/** Everything in the report that would stop the merge. */
export function blockingIssues(report: PreviewReport): Issue[] {
  return [...Object.values(report.sources).flatMap(source => source.blockers), ...report.unreadable];
}
