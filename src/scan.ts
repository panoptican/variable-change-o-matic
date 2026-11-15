import { walkAllNodes, type CancelToken, type ProgressCallback } from './traverse';
import { aliasReferences, nodeReferences, styleReferences, type VariableReference } from './references';

export type ReferenceCounts = Map<string, number>;
export interface ScanResult {
  nodeBindings: ReferenceCounts;
  styleBindings: ReferenceCounts;
  variableAliases: ReferenceCounts;
}

export async function scanFile(onProgress?: ProgressCallback, cancel?: CancelToken): Promise<ScanResult> {
  const nodeBindings: ReferenceCounts = new Map();
  const styleBindings: ReferenceCounts = new Map();
  const variableAliases: ReferenceCounts = new Map();
  const add = (refs: VariableReference[], counts: ReferenceCounts) => {
    for (const ref of refs) counts.set(ref.id, (counts.get(ref.id) ?? 0) + 1);
  };
  await walkAllNodes(node => add(nodeReferences(node), nodeBindings), onProgress, cancel);
  add(styleReferences(), styleBindings);
  add(aliasReferences(), variableAliases);
  return { nodeBindings, styleBindings, variableAliases };
}
