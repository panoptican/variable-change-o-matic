import { allNodes, type ProgressCallback } from './traverse';
import { inspectNodes, type NodeInspection } from './scan';
import { aliasReferences, nodeReferences, styleReferences, variableDependencies, type VariableReference } from './references';
import { isBoundVariableAlias } from './type-guards';

export interface MergeResult {
  replacedCount: number;
  replacedPerVariable: Record<string, number>;
  deletedCount: number;
  warnings: string[];
}

function getVariable(id: string): Variable {
  const variable = figma.variables.getVariableById(id);
  if (!variable) throw new Error(`Variable "${id}" no longer exists. Refresh variables and try again.`);
  return variable;
}

function validateMerge(keepId: string, sourceIds: string[]): { keep: Variable; deletionOrder: Variable[] } {
  if (!keepId || sourceIds.length === 0 || sourceIds.some(id => !id)) throw new Error('Select a keep variable and at least one valid source variable.');
  if (sourceIds.includes(keepId)) throw new Error('The keep variable cannot also be a merge source.');
  const keep = getVariable(keepId);
  const sources = new Map(sourceIds.map(id => [id, getVariable(id)]));
  for (const source of sources.values()) {
    if (source.remote) throw new Error(`Library variable "${source.name}" cannot be deleted. Select local source variables.`);
    if (source.resolvedType !== keep.resolvedType) throw new Error(`Type mismatch: "${source.name}" is ${source.resolvedType}; "${keep.name}" is ${keep.resolvedType}.`);
  }

  // Remapping an alias in the keep variable's dependency graph would make a cycle.
  const visited = new Set<string>();
  const dependencies = [keep.id];
  while (dependencies.length) {
    const id = dependencies.pop()!;
    if (sources.has(id)) throw new Error(`The keep variable depends on source "${sources.get(id)!.name}"; merging would create an alias cycle.`);
    if (visited.has(id)) continue;
    visited.add(id);
    dependencies.push(...variableDependencies(getVariable(id)));
  }

  // Remove dependants first. If remove() fails, no surviving source depends on one already removed.
  const order: Variable[] = [];
  const complete = new Set<string>();
  const active = new Set<string>();
  const visit = (source: Variable) => {
    if (complete.has(source.id)) return;
    if (active.has(source.id)) throw new Error('Source variables contain an alias cycle. Resolve it before merging.');
    active.add(source.id);
    for (const id of variableDependencies(source)) {
      if (sources.has(id)) visit(sources.get(id)!);
    }
    active.delete(source.id);
    complete.add(source.id);
    order.push(source);
  };
  for (const source of sources.values()) visit(source);
  return { keep, deletionOrder: order.reverse() };
}

export async function executeMerge(keepId: string, mergeIds: string[], onProgress?: ProgressCallback, reuse?: NodeInspection): Promise<MergeResult> {
  const sourceIds = [...new Set(mergeIds)];
  const sourceSet = new Set(sourceIds);
  const initial = validateMerge(keepId, sourceIds);
  const result: MergeResult = { replacedCount: 0, replacedPerVariable: {}, deletedCount: 0, warnings: [] };
  const warn = (message: string) => { result.warnings.push(message); console.warn(message); };
  // A layer Figma will not fully read may hold a source binding we cannot see.
  const unreadable = (location: string, error: unknown) => warn(`${location}: could not be read (${error}), so it may still use a source variable. Fix the layer in Figma and try again.`);
  let refs: VariableReference[];

  try {
    // Preview's walk is reused when nothing in the document has changed since. Every
    // reference is still re-read before it is replaced, and the final audit below always
    // walks the whole file again, so a stale entry can stop a merge but never hide a binding.
    const inspection = reuse ?? await inspectNodes(onProgress);
    for (const entry of inspection.unreadable) warn(`${entry}. This layer could not be read, so it may still use a source variable. Fix the layer in Figma and try again.`);
    // Update owners first so inherited consumers are verified without creating overrides.
    refs = [...styleReferences(), ...inspection.refs, ...inspection.instanceRefs, ...aliasReferences(sourceSet)];
    validateMerge(keepId, sourceIds);
  } catch (error) {
    warn(`Could not inspect the complete file: ${error}. No source variables were deleted.`);
    return result;
  }

  const targets = refs.filter(ref => sourceSet.has(ref.id));
  for (const ref of targets) {
    if (!ref.replace) warn(`${ref.location}: this variable reference is not supported for safe replacement.`);
  }
  if (result.warnings.length) {
    warn('Merge stopped before replacement. All source variables were retained.');
    return result;
  }

  // Isolate this merge from earlier plugin writes. Inspection/safe stops do not
  // mutate the file, so begin the undo step only immediately before replacement.
  figma.commitUndo();
  try {
    for (const ref of targets) {
      try {
        const current = ref.read();
        // A main component/style change may already have updated an inherited reference.
        if (isBoundVariableAlias(current) && current.id === keepId) continue;
        if (!isBoundVariableAlias(current) || current.id !== ref.id) throw new Error('Binding changed since inspection');
        ref.replace!(initial.keep);
        const updated = ref.read();
        if (!isBoundVariableAlias(updated) || updated.id !== keepId) throw new Error('Replacement could not be verified');
        result.replacedCount++;
        result.replacedPerVariable[ref.id] = (result.replacedPerVariable[ref.id] ?? 0) + 1;
      } catch (error) {
        warn(`${ref.location}: ${error}`);
      }
    }

    try {
      const validated = validateMerge(keepId, sourceIds);
      // No await or progress callback between this full audit and deletion.
      const remaining: VariableReference[] = [];
      for (const node of allNodes()) remaining.push(...nodeReferences(node, unreadable).filter(ref => sourceSet.has(ref.id)));
      remaining.push(...styleReferences().filter(ref => sourceSet.has(ref.id)), ...aliasReferences(sourceSet).filter(ref => sourceSet.has(ref.id)));
      for (const ref of remaining) warn(`${ref.location}: still references source "${ref.id}".`);
      if (!result.warnings.length) {
        for (const variable of validated.deletionOrder) {
          try {
            variable.remove();
            result.deletedCount++;
          } catch (error) {
            warn(`Could not delete "${variable.name}": ${error}. Remaining source variables were retained.`);
            break;
          }
        }
      }
    } catch (error) {
      warn(`Could not verify the completed merge: ${error}. Source variables were retained.`);
    }
    if (result.warnings.length && result.deletedCount === 0) warn('No source variables were deleted. Successful replacements remain; use Undo to revert them or resolve the warnings and retry.');
    return result;
  } finally {
    // Partial replacements and exceptional exits must also be undoable alone.
    figma.commitUndo();
  }
}
