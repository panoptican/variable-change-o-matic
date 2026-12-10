import { allNodes, loadAllPages, withHiddenInstanceChildrenAsync, type ProgressCallback } from './traverse';
import { inspectNodes, unreadableIssue, unsupportedIssue, type NodeInspection } from './scan';
import { aliasReferences, nodeReferences, styleReferences, variableDependencies, type VariableReference } from './references';
import { isBoundVariableAlias } from './type-guards';
import { errorMessage, issueText, type Issue } from './issues';
import { scopeIssues } from './scopes';

/**
 * How a merge ended. `stopped`: it found something it can't do safely and changed nothing.
 * `incomplete`: it rewrote some references but couldn't finish, so every source it had not
 * deleted is kept. `complete`: every reference moved and every source was deleted.
 */
export type MergeOutcome = 'complete' | 'stopped' | 'incomplete';

export interface MergeResult {
  outcome: MergeOutcome;
  replacedCount: number;
  replacedPerVariable: Record<string, number>;
  deletedCount: number;
  deletedIds: string[];
  issues: Issue[];
}

/**
 * The merge was refused before it changed anything: a chosen variable is missing or can't be
 * merged, or the file couldn't be checked. The window shows these on the form, choices intact.
 */
export class MergeRefusedError extends Error {}

async function getVariable(id: string): Promise<Variable> {
  const variable = await figma.variables.getVariableByIdAsync(id);
  if (!variable) throw new MergeRefusedError(`A chosen variable is no longer in this file (${id}). It may have been deleted; choose again.`);
  return variable;
}

async function validateMerge(keepId: string, sourceIds: string[]): Promise<{ keep: Variable; deletionOrder: Variable[] }> {
  if (!keepId || sourceIds.length === 0 || sourceIds.some(id => !id)) throw new MergeRefusedError('Select a keep variable and at least one valid source variable.');
  if (sourceIds.includes(keepId)) throw new MergeRefusedError('The keep variable cannot also be a merge source.');
  const [keep, sourceEntries, collections] = await Promise.all([
    getVariable(keepId),
    Promise.all(sourceIds.map(async id => [id, await getVariable(id)] as const)),
    figma.variables.getLocalVariableCollectionsAsync(),
  ]);
  const sources = new Map<string, Variable>(sourceEntries);
  for (const source of sources.values()) {
    if (source.remote) throw new MergeRefusedError(`Library variable "${source.name}" cannot be deleted. Select local source variables.`);
    if (source.resolvedType !== keep.resolvedType) throw new MergeRefusedError(`Type mismatch: "${source.name}" is ${source.resolvedType}; "${keep.name}" is ${keep.resolvedType}.`);
  }

  // Remapping an alias in the keep variable's dependency graph would make a cycle.
  const visited = new Set<string>();
  const dependencies = [keep.id];
  while (dependencies.length) {
    const id = dependencies.pop()!;
    if (sources.has(id)) throw new MergeRefusedError(`The keep variable depends on source "${sources.get(id)!.name}"; merging would create an alias cycle.`);
    if (visited.has(id)) continue;
    visited.add(id);
    dependencies.push(...await variableDependencies(await getVariable(id), collections));
  }

  // Remove dependants first. If remove() fails, no surviving source depends on one already removed.
  const order: Variable[] = [];
  const complete = new Set<string>();
  const active = new Set<string>();
  const visit = async (source: Variable) => {
    if (complete.has(source.id)) return;
    if (active.has(source.id)) throw new MergeRefusedError('Source variables contain an alias cycle. Resolve it before merging.');
    active.add(source.id);
    for (const id of await variableDependencies(source, collections)) {
      if (sources.has(id)) await visit(sources.get(id)!);
    }
    active.delete(source.id);
    complete.add(source.id);
    order.push(source);
  };
  for (const source of sources.values()) await visit(source);
  return { keep, deletionOrder: order.reverse() };
}

export interface MergeHooks {
  /**
   * Runs after every check has passed and just before the first write, such as saving a
   * version. Throwing refuses the merge with nothing changed.
   */
  beforeWrite?: () => Promise<void>;
  /**
   * Runs synchronously inside the merge's undo step once the outcome is known, so a record
   * of it is written even if the window closes and is undone together with the merge.
   * Not called when the merge stops having written nothing.
   */
  onFinished?: (result: MergeResult) => void;
}

/** A safe stop: nothing has been written, so there is no undo step to make. */
function stopped(result: MergeResult): MergeResult {
  result.outcome = 'stopped';
  return result;
}

const nestingDepth = (ref: VariableReference) => (ref.nodeId ? ref.nodeId.split(';').length : 0);

/** A stable sort, so references at the same depth keep their walk order. */
function byNestingDepth(refs: VariableReference[]): VariableReference[] {
  return refs.map((ref, index) => ({ ref, index }))
    .sort((a, b) => nestingDepth(a.ref) - nestingDepth(b.ref) || a.index - b.index)
    .map(({ ref }) => ref);
}

export async function executeMerge(keepId: string, mergeIds: string[], onProgress?: ProgressCallback, reuse?: NodeInspection, hooks: MergeHooks = {}): Promise<MergeResult> {
  const sourceIds = [...new Set(mergeIds)];
  const sourceSet = new Set(sourceIds);
  const initial = await validateMerge(keepId, sourceIds);
  const sourceNames = new Map(initial.deletionOrder.map(source => [source.id, source.name]));
  const result: MergeResult = { outcome: 'complete', replacedCount: 0, replacedPerVariable: {}, deletedCount: 0, deletedIds: [], issues: [] };
  const report = (issue: Issue) => { result.issues.push(issue); console.warn(issueText(issue)); };
  let refs: VariableReference[];

  try {
    // Preview's walk is reused when nothing in the document has changed since. Every
    // reference is still re-read before it is replaced, and the final audit below always
    // walks the whole file again, so a stale entry can stop a merge but never hide a binding.
    const inspection = reuse ?? await inspectNodes(onProgress);
    // A layer Figma will not fully read may hold a source binding we cannot see.
    for (const issue of inspection.unreadable) report(issue);
    // Update owners first so inherited consumers are verified without creating overrides.
    // An instance layer inherits from a layer with fewer ID segments (`I<instance>;<layer>`
    // inherits from `<layer>`), so instance references go shallowest first; walk order alone
    // can reach an instance on one page before the component layer it inherits from.
    const [styles, aliases] = await Promise.all([styleReferences(), aliasReferences(sourceSet)]);
    refs = [...styles, ...inspection.refs, ...byNestingDepth(inspection.instanceRefs), ...aliases];
  } catch (error) {
    throw new MergeRefusedError(`Couldn’t check the whole file: ${errorMessage(error)}. Nothing changed.`);
  }
  // A chosen variable deleted while the file was being checked is a refusal like any other.
  const checked = await validateMerge(keepId, sourceIds);

  const targets = refs.filter(ref => sourceSet.has(ref.id));
  for (const ref of targets) {
    if (!ref.replace) report(unsupportedIssue(ref));
  }
  // B-07: the keep variable must be scoped for every use of every source.
  for (const issue of scopeIssues(checked.keep, targets)) report(issue);
  if (result.issues.length) return stopped(result);

  // Keep hidden instance children accessible through font loading, replacement, and final audit.
  return withHiddenInstanceChildrenAsync(async () => {
    // B-02: text layers need their fonts loaded before they can be rewritten. A font that
    // won't load stops the merge here, before anything is written.
    const fonts = new Map<string, Promise<void>>();
    const loadFont = (font: FontName) => {
      const key = `${font.family}\u0000${font.style}`;
      if (!fonts.has(key)) fonts.set(key, figma.loadFontAsync(font));
      return fonts.get(key)!;
    };
    for (const ref of targets) {
      if (!ref.prepare) continue;
      try {
        await ref.prepare(checked.keep, loadFont);
      } catch (error) {
        report({ kind: 'font', location: ref.location, detail: errorMessage(error), nodeId: ref.nodeId, sourceId: ref.id });
      }
    }
    if (result.issues.length) return stopped(result);

    if (hooks.beforeWrite) {
      try {
        await hooks.beforeWrite();
      } catch (error) {
        throw error instanceof MergeRefusedError ? error : new MergeRefusedError(errorMessage(error));
      }
    }
    // Loading fonts and saving a version yield to Figma, so check the choices once more.
    const ready = hooks.beforeWrite || targets.some(ref => ref.prepare) ? await validateMerge(keepId, sourceIds) : checked;

    // Isolate this merge from earlier plugin writes. Inspection/safe stops do not
    // mutate the file, so begin the undo step only immediately before replacement.
    figma.commitUndo();
    let attempted = 0;
    try {
      // Locations already reported as failed rewrites, so the audit does not report them twice.
      const failed = new Set<string>();
      for (const ref of targets) {
        try {
          const current = ref.read();
          // A main component/style change may already have updated an inherited reference.
          if (isBoundVariableAlias(current) && current.id === keepId) continue;
          if (!isBoundVariableAlias(current) || current.id !== ref.id) throw new Error('The binding changed after the file was checked');
          attempted++;
          ref.replace!(ready.keep);
          const updated = ref.read();
          if (!isBoundVariableAlias(updated) || updated.id !== keepId) throw new Error('The rewrite could not be verified');
          result.replacedCount++;
          result.replacedPerVariable[ref.id] = (result.replacedPerVariable[ref.id] ?? 0) + 1;
        } catch (error) {
          failed.add(ref.location);
          report({ kind: 'rewrite', location: ref.location, detail: errorMessage(error), nodeId: ref.nodeId, sourceId: ref.id });
        }
      }

      try {
        const [validated, , auditedStyles, auditedAliases] = await Promise.all([
          validateMerge(keepId, sourceIds),
          loadAllPages(),
          styleReferences(),
          aliasReferences(sourceSet),
        ]);
        // No await or progress callback between this node audit and deletion.
        const remaining: VariableReference[] = [];
        const unreadable = (location: string, error: unknown, nodeId: string) => report(unreadableIssue(location, error, nodeId));
        for (const node of allNodes()) remaining.push(...nodeReferences(node, unreadable).filter(ref => sourceSet.has(ref.id)));
        remaining.push(...auditedStyles.filter(ref => sourceSet.has(ref.id)), ...auditedAliases.filter(ref => sourceSet.has(ref.id)));
        for (const ref of remaining) {
          if (failed.has(ref.location)) continue;
          report({ kind: 'remaining', location: ref.location, detail: `still uses "${sourceNames.get(ref.id) ?? ref.id}"`, nodeId: ref.nodeId, sourceId: ref.id });
        }
        if (!result.issues.length) {
          for (const variable of validated.deletionOrder) {
            try {
              variable.remove();
              result.deletedCount++;
              result.deletedIds.push(variable.id);
            } catch (error) {
              report({ kind: 'delete', location: `Variable "${variable.name}"`, detail: errorMessage(error), sourceId: variable.id });
              break;
            }
          }
        }
      } catch (error) {
        report({ kind: 'failed', location: 'The final check', detail: errorMessage(error) });
      }
      if (result.issues.length) result.outcome = attempted > 0 || result.deletedCount > 0 ? 'incomplete' : 'stopped';
      // Only a merge that wrote is recorded. A stop that wrote nothing must leave the file,
      // and the previous record, as they were.
      if (result.outcome !== 'stopped') {
        try {
          hooks.onFinished?.(result);
        } catch (error) {
          console.warn(`Could not record the merge result: ${errorMessage(error)}`);
        }
      }
      return result;
    } finally {
      // Partial replacements and exceptional exits must also be undoable alone.
      figma.commitUndo();
    }
  });
}
