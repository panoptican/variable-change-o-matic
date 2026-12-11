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
  /**
   * References a merge won't write itself, because rewriting their owner (an attached
   * style, or the main component an instance inherits from) updates them. Preview leaves
   * them out of its counts; merge still re-reads and verifies every one.
   */
  inherited: Set<VariableReference>;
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

export function unsupportedIssue(ref: VariableReference): Issue {
  return { kind: ref.blocked?.kind ?? 'unsupported', location: ref.location, detail: ref.blocked?.detail, nodeId: ref.nodeId, sourceId: ref.id };
}

/** The style a layer field takes its paints, effects, grids or type from, by field path. */
const STYLE_FIELDS: [prefix: string, styleField: string][] = [
  ['.fills', 'fillStyleId'], ['.strokes', 'strokeStyleId'], ['.effects', 'effectStyleId'], ['.layoutGrids', 'gridStyleId'],
];
const TYPE_FIELDS = new Set(['.fontFamily', '.fontStyle', '.fontWeight', '.fontSize', '.lineHeight', '.letterSpacing', '.paragraphSpacing', '.paragraphIndent']);

function styleFieldFor(path: string): string | undefined {
  for (const [prefix, styleField] of STYLE_FIELDS) if (path.startsWith(prefix)) return styleField;
  return TYPE_FIELDS.has(path.split('[')[0]) ? 'textStyleId' : undefined;
}

/** True when the layer's field comes from an attached style (a mixed or empty style ID does not count). */
function fromStyle(node: SceneNode, path: string): boolean {
  const styleField = styleFieldFor(path);
  if (!styleField || !(styleField in node)) return false;
  try {
    const styleId = (node as unknown as Record<string, unknown>)[styleField];
    return typeof styleId === 'string' && styleId !== '';
  } catch {
    return false;
  }
}

/**
 * The layers an instance layer may inherit a binding from, nearest first. An instance
 * sublayer's ID is `I<instance>;<layer in its component>`, with one more segment per level
 * of nesting, so dropping leading segments walks up to the component's own layer.
 */
export function ownerCandidates(nodeId: string): string[] {
  if (!nodeId.startsWith('I')) return [];
  const parts = nodeId.slice(1).split(';');
  const owners: string[] = [];
  for (let index = 1; index < parts.length; index++) {
    const rest = parts.slice(index);
    owners.push(rest.length === 1 ? rest[0] : `I${rest.join(';')}`);
  }
  return owners;
}

const bindingKey = (nodeId: string, path: string, id: string) => `${nodeId}\u0000${path}\u0000${id}`;

export async function inspectNodes(onProgress?: ProgressCallback, cancel?: CancelToken): Promise<NodeInspection> {
  const inspection: NodeInspection = { refs: [], instanceRefs: [], unreadable: [], inherited: new Set() };
  // An instance's own layer inherits from its main component, which its ID doesn't name.
  const mainComponents = new Map<VariableReference, string>();
  await walkAllNodes(async node => {
    const found = nodeReferences(node, (location, error, nodeId) => inspection.unreadable.push(unreadableIssue(location, error, nodeId)));
    if (!found.length) return;
    // Walking up the parents and reading style IDs is costly, so only layers with references pay for it.
    for (const ref of found) if (ref.path && fromStyle(node, ref.path)) inspection.inherited.add(ref);
    if (isInsideInstance(node)) {
      if (node.type === 'INSTANCE') {
        try {
          const main = await node.getMainComponentAsync();
          if (main) for (const ref of found) mainComponents.set(ref, main.id);
        } catch {
          // Without its main component the binding is counted as a rewrite, which is the safe side.
        }
      }
      inspection.instanceRefs.push(...found);
    } else inspection.refs.push(...found);
  }, onProgress, cancel);

  // An instance binding equal to its owner's binding at the same field moves with the owner.
  const bindings = new Set<string>();
  for (const ref of [...inspection.refs, ...inspection.instanceRefs]) {
    if (ref.nodeId && ref.path) bindings.add(bindingKey(ref.nodeId, ref.path, ref.id));
  }
  for (const ref of inspection.instanceRefs) {
    if (!ref.nodeId || !ref.path || inspection.inherited.has(ref)) continue;
    const main = mainComponents.get(ref);
    const owners = [...(main ? [main] : []), ...ownerCandidates(ref.nodeId)];
    if (owners.some(owner => bindings.has(bindingKey(owner, ref.path!, ref.id)))) inspection.inherited.add(ref);
  }
  return inspection;
}

export async function scanFile(onProgress?: ProgressCallback, cancel?: CancelToken): Promise<ScanResult> {
  const nodeBindings: ReferenceCounts = new Map();
  const styleBindings: ReferenceCounts = new Map();
  const variableAliases: ReferenceCounts = new Map();
  const add = (refs: VariableReference[], counts: ReferenceCounts) => {
    for (const ref of refs) counts.set(ref.id, (counts.get(ref.id) ?? 0) + 1);
  };
  const [inspection, styles, aliases] = await Promise.all([
    inspectNodes(onProgress, cancel),
    styleReferences(),
    aliasReferences(),
  ]);
  add(inspection.refs, nodeBindings);
  add(inspection.instanceRefs, nodeBindings);
  add(styles, styleBindings);
  add(aliases, variableAliases);
  return { nodeBindings, styleBindings, variableAliases, unreadable: inspection.unreadable, inspection };
}
