import type { CancelToken, ProgressCallback } from './traverse';
import { inspectNodes, unsupportedIssue, type NodeInspection } from './scan';
import { aliasReferences, styleReferences, type VariableReference } from './references';
import type { Issue } from './issues';

/** What merging one source will do: the references it will rewrite, and what would stop it. */
export interface SourcePreview {
  /** Layer, style and variable-alias references the merge will write itself. */
  nodes: number;
  styles: number;
  aliases: number;
  /** References the merge can't rewrite safely. Any one of them stops the merge. */
  blockers: Issue[];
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
  sourceIds: string[],
  onProgress?: ProgressCallback,
  cancel?: CancelToken,
): Promise<{ report: PreviewReport; inspection: NodeInspection }> {
  const sourceSet = new Set(sourceIds);
  const sources: Record<string, SourcePreview> = {};
  for (const id of sourceSet) sources[id] = { nodes: 0, styles: 0, aliases: 0, blockers: [] };
  const inspection = await inspectNodes(onProgress, cancel);
  const tally = (refs: VariableReference[], field: 'nodes' | 'styles' | 'aliases') => {
    for (const ref of refs) {
      const source = sources[ref.id];
      if (!source) continue;
      if (!ref.replace) source.blockers.push(unsupportedIssue(ref));
      else if (!inspection.inherited.has(ref)) source[field]++;
    }
  };
  tally([...inspection.refs, ...inspection.instanceRefs], 'nodes');
  tally(styleReferences(), 'styles');
  tally(aliasReferences(sourceSet), 'aliases');
  return { report: { sources, unreadable: inspection.unreadable }, inspection };
}

/** References a merge will rewrite, across all sources. */
export function rewriteCount(report: PreviewReport): number {
  return Object.values(report.sources).reduce((total, source) => total + source.nodes + source.styles + source.aliases, 0);
}

/** Everything in the report that would stop the merge. */
export function blockingIssues(report: PreviewReport): Issue[] {
  return [...Object.values(report.sources).flatMap(source => source.blockers), ...report.unreadable];
}
