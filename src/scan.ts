import { walkAllNodes, type ProgressCallback } from "./traverse";
import { hasBoundVariables, isBoundVariableAlias, isPaintWithBoundVariables } from "./type-guards";

export type ReferenceCounts = Map<string, number>;

export interface ScanResult {
  nodeBindings: ReferenceCounts;
  variableAliases: ReferenceCounts;
}

function extractBindings(
  node: SceneNode, 
  nodeCounts: ReferenceCounts
) {
  if (!hasBoundVariables(node)) return;

  for (const [_prop, binding] of Object.entries(node.boundVariables)) {
    if (Array.isArray(binding)) {
      for (const item of binding) {
        if (isBoundVariableAlias(item)) {
          nodeCounts.set(item.id, (nodeCounts.get(item.id) || 0) + 1);
        }
      }
    } else if (isBoundVariableAlias(binding)) {
      nodeCounts.set(binding.id, (nodeCounts.get(binding.id) || 0) + 1);
    }
  }
}

export async function scanFile(onProgress?: ProgressCallback): Promise<ScanResult> {
  const nodeBindings: ReferenceCounts = new Map();
  const variableAliases: ReferenceCounts = new Map();

  await walkAllNodes((node) => {
    extractBindings(node, nodeBindings);
  }, onProgress);

  const allVariables = figma.variables.getLocalVariables();
  for (const variable of allVariables) {
    for (const modeId of Object.keys(variable.valuesByMode)) {
      const value = variable.valuesByMode[modeId];
      if (typeof value === "object" && value !== null && "type" in value && (value as any).type === "VARIABLE_ALIAS") {
        const targetId = (value as any).id;
        variableAliases.set(targetId, (variableAliases.get(targetId) || 0) + 1);
      }
    }
  }

  return { nodeBindings, variableAliases };
}

export function referenceCountsToRecord(counts: ReferenceCounts): Record<string, number> {
  const result: Record<string, number> = {};
  for (const [id, count] of counts) {
    result[id] = count;
  }
  return result;
}

export function recordToReferenceCounts(record: Record<string, number>): ReferenceCounts {
  return new Map(Object.entries(record));
}
