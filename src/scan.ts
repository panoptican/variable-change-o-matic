import { walkAllNodes, type CancelToken, type ProgressCallback } from './traverse';
import { aliasReferences, nodeReferences, styleReferences, type VariableReference } from './references';
import { errorMessage, type Issue } from './issues';

export type ReferenceCounts = Map<string, number>;

/** Every layer binding in the file, as found by one full walk. */
export interface NodeInspection {
  /** References on layers outside instances. */
  refs: VariableReference[];
  /** References on instances and their descendants, which merge updates after their owners. */
  instanceRefs: VariableReference[];
  /** Layers whose bindings could not all be read; any of them may use any variable. */
  unreadable: Issue[];
}

export interface ScanResult {
  nodeBindings: ReferenceCounts;
  styleBindings: ReferenceCounts;
  variableAliases: ReferenceCounts;
  unreadable: Issue[];
  /** Kept so a merge can reuse it while the document is unchanged. */
  inspection: NodeInspection;
}

function isInsideInstance(node: SceneNode): boolean {
  for (let ancestor: BaseNode | null = node; ancestor; ancestor = ancestor.parent) {
    if (ancestor.type === 'INSTANCE') return true;
  }
  return false;
}

export function unreadableIssue(location: string, error: unknown, nodeId?: string): Issue {
  return { kind: 'unreadable', location, detail: errorMessage(error), nodeId };
}

export async function inspectNodes(onProgress?: ProgressCallback, cancel?: CancelToken): Promise<NodeInspection> {
  const inspection: NodeInspection = { refs: [], instanceRefs: [], unreadable: [] };
  await walkAllNodes(node => {
    const found = nodeReferences(node, (location, error, nodeId) => inspection.unreadable.push(unreadableIssue(location, error, nodeId)));
    // Walking up the parents is costly, so only layers with references pay for it.
    if (found.length) (isInsideInstance(node) ? inspection.instanceRefs : inspection.refs).push(...found);
  }, onProgress, cancel);
  return inspection;
}

export async function scanFile(onProgress?: ProgressCallback, cancel?: CancelToken): Promise<ScanResult> {
  const nodeBindings: ReferenceCounts = new Map();
  const styleBindings: ReferenceCounts = new Map();
  const variableAliases: ReferenceCounts = new Map();
  const add = (refs: VariableReference[], counts: ReferenceCounts) => {
    for (const ref of refs) counts.set(ref.id, (counts.get(ref.id) ?? 0) + 1);
  };
  const inspection = await inspectNodes(onProgress, cancel);
  add(inspection.refs, nodeBindings);
  add(inspection.instanceRefs, nodeBindings);
  add(styleReferences(), styleBindings);
  add(aliasReferences(), variableAliases);
  return { nodeBindings, styleBindings, variableAliases, unreadable: inspection.unreadable, inspection };
}
