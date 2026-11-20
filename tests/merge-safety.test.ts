import test from 'node:test';
import assert from 'node:assert/strict';
import { executeMerge, MergeRefusedError, type MergeResult } from '../src/replace';
import { scanFile } from '../src/scan';
import { issueText } from '../src/issues';

const text = (result: MergeResult) => result.issues.map(issueText).join('\n');

const alias = (id: string) => ({ type: 'VARIABLE_ALIAS', id });
const solid = (id?: string) => ({ type: 'SOLID', color: { r: 1, g: 0, b: 0 }, ...(id ? { boundVariables: { color: alias(id) } } : {}) });

function fixture(nodes: any[] = [], styles: any[] = []) {
  for (const node of nodes) {
    const descriptor = Object.getOwnPropertyDescriptor(node, 'boundVariables');
    if (descriptor?.get) continue;
    const original = node.boundVariables ?? {};
    const arrayFields = ['fills', 'strokes', 'effects', 'layoutGrids'].filter(field => field in node);
    if (!arrayFields.length) continue;
    const ids = (value: any): any[] => {
      if (value?.type === 'VARIABLE_ALIAS' && typeof value.id === 'string') return [value];
      if (Array.isArray(value)) return value.flatMap(ids);
      if (value && typeof value === 'object') return Object.values(value).flatMap(ids);
      return [];
    };
    Object.defineProperty(node, 'boundVariables', { get: () => ({ ...original, ...Object.fromEntries(arrayFields.map(field => [field, ids(node[field])])) }) });
  }
  for (const style of styles) {
    const field = style.type === 'PAINT' ? 'paints' : style.type === 'EFFECT' ? 'effects' : 'layoutGrids';
    if (!style[field]?.some((item: any) => item.boundVariables)) continue;
    Object.defineProperty(style, 'boundVariables', { get: () => ({ [field]: style[field].flatMap((item: any) => Object.values(item.boundVariables ?? {})) }) });
  }
  const removed: string[] = [];
  const variables = new Map<string, any>();
  const variable = (id: string, valuesByMode: any = { mode: { r: 1, g: 0, b: 0 } }) => {
    const value = { id, name: id, resolvedType: 'COLOR', remote: false, valuesByMode,
      setValueForMode(mode: string, value: any) { this.valuesByMode = { ...this.valuesByMode, [mode]: value }; },
      remove() { removed.push(id); variables.delete(id); } };
    variables.set(id, value);
    return value;
  };
  const keep = variable('keep');
  const source = variable('source');
  const api = {
    mixed: Symbol('mixed'), skipInvisibleInstanceChildren: true,
    commitUndo() {},
    root: { children: [{ children: nodes }] },
    variables: {
      getVariableById: (id: string) => variables.get(id) ?? null,
      getLocalVariables: () => [...variables.values()],
      getLocalVariableCollections: (): any[] => [],
      setBoundVariableForPaint: (paint: any, field: string, value: any) => ({ ...paint, boundVariables: { ...paint.boundVariables, [field]: alias(value.id) } }),
      setBoundVariableForEffect: (effect: any, field: string, value: any) => ({ ...effect, boundVariables: { ...effect.boundVariables, [field]: alias(value.id) } }),
      setBoundVariableForLayoutGrid: (grid: any, field: string, value: any) => ({ ...grid, boundVariables: { ...grid.boundVariables, [field]: alias(value.id) } }),
    },
    getLocalTextStyles: () => styles.filter(s => s.type === 'TEXT'),
    getLocalPaintStyles: () => styles.filter(s => s.type === 'PAINT'),
    getLocalEffectStyles: () => styles.filter(s => s.type === 'EFFECT'),
    getLocalGridStyles: () => styles.filter(s => s.type === 'GRID'),
  };
  (globalThis as any).figma = api;
  return { api, variables, variable, keep, source, removed };
}

const paintNode = () => ({ type: 'RECTANGLE', id: 'node', name: 'Swatch', fills: [solid('source')], boundVariables: { fills: [alias('source')] } });

test('a rejected paint replacement retains all source variables', async () => {
  const f = fixture([paintNode()]);
  f.api.variables.setBoundVariableForPaint = () => { throw new Error('API refused'); };
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.replacedCount, 0);
  assert.equal(result.deletedCount, 0);
  assert.deepEqual(f.removed, []);
  assert.match(text(result), /Swatch.*fills.*API refused/);
});

test('a rejected array assignment is reported and is not counted as replaced', async () => {
  const node = paintNode();
  Object.defineProperty(node, 'fills', { get: () => [solid('source')], set: () => { throw new Error('read only'); } });
  const f = fixture([node]);
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.replacedCount, 0);
  assert.equal(result.deletedCount, 0);
  assert.deepEqual(f.removed, []);
  assert.match(text(result), /read only/);
});

test('an API that silently ignores a replacement cannot authorize deletion', async () => {
  const f = fixture([paintNode()]);
  f.api.variables.setBoundVariableForPaint = (paint: any) => paint;
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.replacedCount, 0);
  assert.equal(result.deletedCount, 0);
  assert.deepEqual(f.removed, []);
});

test('paint summary aliases are not paint indices', async () => {
  const node = { ...paintNode(), fills: [solid(), solid('source'), solid('keep')] };
  const f = fixture([node]);
  const before = await scanFile();
  const result = await executeMerge('keep', ['source']);
  assert.equal(before.nodeBindings.get('source'), 1);
  assert.equal(result.replacedCount, 1);
  assert.deepEqual(node.fills, [solid(), solid('keep'), solid('keep')]);
  assert.deepEqual(f.removed, ['source']);
});

for (const type of ['GRADIENT_LINEAR', 'GRADIENT_RADIAL', 'GRADIENT_ANGULAR', 'GRADIENT_DIAMOND']) {
  test(`${type} replaces actual ColorStop bindings and preserves geometry`, async () => {
    const gradient = { type, gradientTransform: [[1, 0, 0], [0, 1, 0]], opacity: 0.7,
      gradientStops: [
        { position: 0, color: { r: 1, g: 0, b: 0, a: 1 }, boundVariables: { color: alias('source') } },
        { position: 0.5, color: { r: 0, g: 1, b: 0, a: 1 }, boundVariables: { color: alias('keep') } },
        { position: 1, color: { r: 0, g: 0, b: 1, a: 1 }, boundVariables: { color: alias('source') } },
      ] };
    const node = { ...paintNode(), fills: [gradient] };
    fixture([node]);
    const before = await scanFile();
    const result = await executeMerge('keep', ['source']);
    assert.equal(before.nodeBindings.get('source'), 2);
    assert.equal(result.replacedCount, 2);
    assert.equal(result.deletedCount, 1);
    assert.deepEqual(node.fills[0].gradientTransform, [[1, 0, 0], [0, 1, 0]]);
    assert.equal(node.fills[0].opacity, 0.7);
    assert.deepEqual(node.fills[0].gradientStops.map(s => s.boundVariables.color), [alias('keep'), alias('keep'), alias('keep')]);
  });
}

test('effects and local paint styles are counted and replaced from their payloads', async () => {
  const node = { type: 'RECTANGLE', id: 'node', name: 'Effects', effects: [{ type: 'DROP_SHADOW', boundVariables: { color: alias('source') } }], boundVariables: { effects: [alias('source')] } };
  const style = { id: 'style', type: 'PAINT', name: 'Local paint', paints: [solid(), solid('source')], boundVariables: { paints: [alias('source')] } };
  fixture([node], [style]);
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.replacedCount, 2);
  assert.equal(result.deletedCount, 1);
  assert.deepEqual(style.paints, [solid(), solid('keep')]);
  assert.deepEqual(node.effects[0].boundVariables, { color: alias('keep') });
});

test('unsupported nested component bindings block deletion', async () => {
  const f = fixture([{ id: 'component', name: 'Component', type: 'COMPONENT', boundVariables: {}, componentPropertyDefinitions: { 'label#1': { type: 'TEXT', defaultValue: 'Hello', boundVariables: { defaultValue: alias('source') } } } }]);
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.deletedCount, 0);
  assert.deepEqual(f.removed, []);
  assert.match(text(result), /componentPropertyDefinitions/);
});

test('unsupported text range bindings are retained instead of replacing a whole text node', async () => {
  const f = fixture([{ id: 'text', name: 'Mixed text', type: 'TEXT', boundVariables: { fontSize: [alias('source')] }, setBoundVariable() { throw new Error('must not overwrite whole node'); } }]);
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.deletedCount, 0);
  assert.equal(result.replacedCount, 0);
  assert.deepEqual(f.removed, []);
});

test('prototype variable IDs and unknown binding shapes block unsafe deletion', async () => {
  const f = fixture([{ id: 'node', name: 'Prototype', type: 'RECTANGLE', boundVariables: {}, reactions: [{ actions: [{ type: 'SET_VARIABLE', variableId: 'source', variableValue: { type: 'VARIABLE_ALIAS', resolvedType: 'COLOR', value: 'source' } }] }] }]);
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.deletedCount, 0);
  assert.deepEqual(f.removed, []);
  assert.match(text(result), /reactions/);
});

test('keep cannot be included among sources', async () => {
  const f = fixture();
  await assert.rejects(executeMerge('keep', ['keep']), /keep/i);
  assert.deepEqual(f.removed, []);
});

test('missing sources reject before changing nodes', async () => {
  const node = paintNode();
  const f = fixture([node]);
  await assert.rejects(executeMerge('keep', ['source', 'missing']), /missing|no longer exists/i);
  assert.deepEqual(node.fills, [solid('source')]);
  assert.deepEqual(f.removed, []);
});

test('remote source variables reject before changing nodes', async () => {
  const node = paintNode();
  const f = fixture([node]);
  f.source.remote = true;
  await assert.rejects(executeMerge('keep', ['source']), /remote|library/i);
  assert.deepEqual(node.fills, [solid('source')]);
  assert.deepEqual(f.removed, []);
});

test('keep dependencies that would become cyclic reject before changing nodes', async () => {
  const node = paintNode();
  const f = fixture([node]);
  f.keep.valuesByMode = { mode: alias('intermediate') };
  f.variable('intermediate', { mode: alias('source') });
  await assert.rejects(executeMerge('keep', ['source']), /cycle|depends/i);
  assert.deepEqual(node.fills, [solid('source')]);
  assert.deepEqual(f.removed, []);
});

test('keep disappearing during traversal is refused before any change', async () => {
  const node = paintNode();
  const f = fixture([node]);
  await assert.rejects(executeMerge('keep', ['source'], () => { f.variables.delete('keep'); }), (error: unknown) => error instanceof MergeRefusedError && /no longer in this file/.test(error.message));
  assert.deepEqual(node.fills, [solid('source')]);
  assert.deepEqual(f.removed, []);
});

test('duplicates delete once and all variable alias modes are replaced', async () => {
  const f = fixture();
  const semantic = f.variable('semantic', { light: alias('source'), dark: alias('source') });
  const result = await executeMerge('keep', ['source', 'source']);
  assert.equal(result.replacedCount, 2);
  assert.equal(result.deletedCount, 1);
  assert.deepEqual(semantic.valuesByMode, { light: alias('keep'), dark: alias('keep') });
  assert.deepEqual(f.removed, ['source']);
});

test('reference inspection failure retains sources and restores traversal settings', async () => {
  const node = { id: 'node', name: 'Unreadable', type: 'RECTANGLE', get boundVariables() { throw new Error('node removed'); } };
  const f = fixture([node]);
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.deletedCount, 0);
  assert.deepEqual(f.removed, []);
  assert.equal(f.api.skipInvisibleInstanceChildren, true);
  assert.match(text(result), /node removed/);
});

test('empty source selection and empty IDs reject before mutation', async () => {
  const f = fixture();
  await assert.rejects(executeMerge('keep', []), /select|source/i);
  await assert.rejects(executeMerge('keep', ['']), /valid|source/i);
  assert.deepEqual(f.removed, []);
});

test('partial replacement reports only successful writes and retains every source', async () => {
  const good = { ...paintNode(), id: 'good', name: 'Good' };
  const bad = { ...paintNode(), id: 'bad', name: 'Bad', fills: [solid('second')] };
  const f = fixture([bad, good]);
  f.variable('second');
  const normal = f.api.variables.setBoundVariableForPaint;
  f.api.variables.setBoundVariableForPaint = (paint: any, field: string, value: any) => {
    if (paint.boundVariables.color.id === 'second') throw new Error('second write failed');
    return normal(paint, field, value);
  };
  const result = await executeMerge('keep', ['source', 'second']);
  assert.equal(result.replacedCount, 1);
  assert.deepEqual(result.replacedPerVariable, { source: 1 });
  assert.equal(result.deletedCount, 0);
  assert.deepEqual(f.removed, []);
  assert.deepEqual(good.fills, [solid('keep')]);
  assert.deepEqual(bad.fills, [solid('second')]);
});

test('source aliases are deleted in dependent-first order without remapping doomed values', async () => {
  const f = fixture();
  f.source.valuesByMode = { mode: alias('second') };
  f.variable('second');
  const result = await executeMerge('keep', ['second', 'source']);
  assert.equal(result.replacedCount, 0);
  assert.equal(result.deletedCount, 2);
  assert.deepEqual(f.removed, ['source', 'second']);
});

test('a failed source removal preserves the source it still aliases', async () => {
  const f = fixture();
  f.source.valuesByMode = { mode: alias('second') };
  f.source.remove = () => { throw new Error('cannot remove dependant'); };
  f.variable('second');
  const result = await executeMerge('keep', ['second', 'source']);
  assert.equal(result.deletedCount, 0);
  assert.deepEqual(f.removed, []);
  assert.match(text(result), /cannot remove dependant/);
});

test('source-to-source cycles are rejected before mutation', async () => {
  const f = fixture();
  f.source.valuesByMode = { mode: alias('second') };
  f.variable('second', { mode: alias('source') });
  await assert.rejects(executeMerge('keep', ['source', 'second']), /cycle/i);
  assert.deepEqual(f.removed, []);
});

test('a source removed during inspection is refused before any replacement', async () => {
  const node = paintNode();
  const f = fixture([node]);
  let commits = 0;
  f.api.commitUndo = () => { commits++; };
  await assert.rejects(executeMerge('keep', ['source'], () => { f.variables.delete('source'); }), MergeRefusedError);
  assert.deepEqual(node.fills, [solid('source')]);
  assert.equal(commits, 0);
});

test('a binding added after inspection is found by the final audit', async () => {
  const node = paintNode();
  const f = fixture([node]);
  const normal = f.api.variables.setBoundVariableForPaint;
  f.api.variables.setBoundVariableForPaint = (paint: any, field: string, value: any) => {
    f.api.root.children[0].children.push({ id: 'late', name: 'Late binding', type: 'RECTANGLE', boundVariables: { unknown: alias('source') } });
    return normal(paint, field, value);
  };
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.replacedCount, 1);
  assert.equal(result.deletedCount, 0);
  assert.deepEqual(f.removed, []);
  assert.match(text(result), /Late binding/);
});

test('unknown nested binding evidence prevents mutation even alongside supported fills', async () => {
  const node = { ...paintNode(), boundVariables: { fills: [alias('source')], futureField: { nested: alias('source') } } };
  const f = fixture([node]);
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.replacedCount, 0);
  assert.equal(result.deletedCount, 0);
  assert.deepEqual(node.fills, [solid('source')]);
  assert.deepEqual(f.removed, []);
});

test('style reference counts are separate from node and variable counts', async () => {
  const f = fixture([paintNode()], [{ type: 'PAINT', id: 'style', name: 'Style', paints: [solid('source')] }]);
  f.variable('semantic', { mode: alias('source') });
  const result = await scanFile();
  assert.equal(result.nodeBindings.get('source'), 1);
  assert.equal(result.styleBindings.get('source'), 1);
  assert.equal(result.variableAliases.get('source'), 1);
});

test('component variants are inspected through their set instead of throwing getters', async () => {
  const variant = { id: 'variant', type: 'COMPONENT', name: 'Variant', parent: { type: 'COMPONENT_SET' }, boundVariables: {},
    get componentPropertyDefinitions() { throw new Error('definitions only available on parent set'); } };
  const f = fixture([variant, paintNode()]);
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.replacedCount, 1);
  assert.equal(result.deletedCount, 1);
  assert.deepEqual(f.removed, ['source']);
});

test('unexplained style summary references are never treated as unused', async () => {
  const f = fixture([], [{ id: 'style', type: 'PAINT', name: 'Unreadable style', paints: [solid()], boundVariables: { paints: [alias('source')] } }]);
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.deletedCount, 0);
  assert.deepEqual(f.removed, []);
  assert.match(text(result), /Unreadable style/);
});

test('10,000-node synthetic traversal and merge reports progress and leaves no source bindings', async () => {
  const nodes = Array.from({ length: 10_000 }, (_, index) => ({ id: `node-${index}`, name: 'Width', type: 'RECTANGLE', boundVariables: { width: alias('source') },
    setBoundVariable(field: string, value: any) { this.boundVariables = { ...this.boundVariables, [field]: alias(value.id) }; } }));
  const f = fixture(nodes);
  f.keep.resolvedType = 'FLOAT';
  f.source.resolvedType = 'FLOAT';
  let progress: [number, number] = [0, 0];
  const start = performance.now();
  const result = await executeMerge('keep', ['source'], (scanned, total) => { progress = [scanned, total]; });
  const after = await scanFile();
  console.info(`Synthetic 10,000 nodes, merge + final scan: ${(performance.now() - start).toFixed(1)}ms`);
  assert.equal(result.replacedCount, 10_000);
  assert.equal(result.deletedCount, 1);
  assert.equal(after.nodeBindings.get('keep'), 10_000);
  assert.equal(after.nodeBindings.get('source'), undefined);
  assert.deepEqual(progress, [10_000, 10_000]);
  assert.equal(f.api.skipInvisibleInstanceChildren, true);
});

test('style replacement precedes consumers so their style attachment is preserved', async () => {
  const style = { id: 'style', type: 'PAINT', name: 'Shared', paints: [solid('source')] };
  const node = { id: 'consumer', name: 'Style consumer', type: 'RECTANGLE', fillStyleId: 'style', boundVariables: {},
    get fills() { return style.paints; },
    set fills(value) { this.fillStyleId = ''; style.paints = value; } };
  fixture([node], [style]);
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.deletedCount, 1);
  assert.equal(result.replacedCount, 1);
  assert.equal(node.fillStyleId, 'style');
});

test('main component replacement precedes inherited instances without creating overrides', async () => {
  const main = { ...paintNode(), type: 'COMPONENT', id: 'main', name: 'Main' };
  let overrides = 0;
  const instance = { id: 'instance', name: 'Inherited instance', type: 'INSTANCE', boundVariables: {},
    get fills() { return main.fills; },
    set fills(value) { overrides++; main.fills = value; } };
  fixture([main, instance]);
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.deletedCount, 1);
  assert.equal(result.replacedCount, 1);
  assert.equal(overrides, 0);
});

test('composed variable values with nested aliases retain the source', async () => {
  const f = fixture();
  const semantic = f.variable('semantic', { mode: { color: alias('source'), opacity: 60 } });
  const before = await scanFile();
  const result = await executeMerge('keep', ['source']);
  assert.equal(before.variableAliases.get('source'), 1);
  assert.equal(result.deletedCount, 0);
  assert.deepEqual(f.removed, []);
  assert.deepEqual(semantic.valuesByMode, { mode: { color: alias('source'), opacity: 60 } });
  assert.match(text(result), /semantic.*color/);
});

test('keep dependency analysis detects nested composed-color aliases', async () => {
  const f = fixture();
  f.keep.valuesByMode = { mode: { color: alias('source'), opacity: 60 } };
  await assert.rejects(executeMerge('keep', ['source']), /depends|cycle/i);
  assert.deepEqual(f.removed, []);
});

test('extended collection override aliases retain sources instead of disappearing from the audit', async () => {
  const f = fixture();
  f.api.variables.getLocalVariableCollections = () => [{ id: 'extended', name: 'Extended', variableOverrides: { semantic: { 'extension/base': alias('source') } } }];
  const before = await scanFile();
  const result = await executeMerge('keep', ['source']);
  assert.equal(before.variableAliases.get('source'), 1);
  assert.equal(result.deletedCount, 0);
  assert.deepEqual(f.removed, []);
  assert.match(text(result), /Extended.*variableOverrides/);
});

test('nested aliases inside source values stop before deletion ordering can miss a dependency', async () => {
  const f = fixture();
  f.source.valuesByMode = { mode: { color: alias('second'), opacity: 60 } };
  f.variable('second');
  const result = await executeMerge('keep', ['source', 'second']);
  assert.equal(result.deletedCount, 0);
  assert.deepEqual(f.removed, []);
});

// These snapshots model commitUndo boundaries; live Figma Undo still needs a hand pass.
test('each merge brackets its writes separately from earlier and intervening plugin edits', async () => {
  const first = paintNode();
  const second = { ...paintNode(), id: 'second-node', fills: [solid('second')] };
  const f = fixture([first, second]);
  f.variable('second');
  let otherPluginValue = 'earlier edit';
  const snapshots: any[] = [];
  f.api.commitUndo = () => { snapshots.push({
    first: structuredClone(first.fills), second: structuredClone(second.fills),
    variables: [...f.variables.keys()], otherPluginValue,
  }); };
  await executeMerge('keep', ['source']);
  otherPluginValue = 'intervening edit';
  await executeMerge('keep', ['second']);
  assert.equal(snapshots.length, 4);
  assert.deepEqual(snapshots[0].first, [solid('source')]);
  assert.deepEqual(snapshots[1].first, [solid('keep')]);
  assert.equal(snapshots[1].variables.includes('source'), false);
  // The state before the last merge retains the first merge and the other plugin edit.
  assert.deepEqual(snapshots[2].first, [solid('keep')]);
  assert.deepEqual(snapshots[2].second, [solid('second')]);
  assert.equal(snapshots[2].variables.includes('source'), false);
  assert.equal(snapshots[2].variables.includes('second'), true);
  assert.equal(snapshots[2].otherPluginValue, 'intervening edit');
  assert.deepEqual(snapshots[3].second, [solid('keep')]);
  assert.equal(snapshots[3].variables.includes('second'), false);
});

test('partial replacement is committed even when another rewrite fails', async () => {
  const good = paintNode();
  const bad = { ...paintNode(), id: 'bad', fills: [solid('second')] };
  const f = fixture([bad, good]);
  f.variable('second');
  const snapshots: any[] = [];
  f.api.commitUndo = () => { snapshots.push(structuredClone(good.fills)); };
  const normal = f.api.variables.setBoundVariableForPaint;
  f.api.variables.setBoundVariableForPaint = (paint: any, field: string, value: any) => {
    if (paint.boundVariables.color.id === 'second') throw new Error('refused');
    return normal(paint, field, value);
  };
  const result = await executeMerge('keep', ['source', 'second']);
  assert.equal(result.replacedCount, 1);
  assert.equal(result.deletedCount, 0);
  assert.deepEqual(snapshots, [[solid('source')], [solid('keep')]]);
});

test('unexpected failure after a write still closes the undo boundary', async () => {
  const node = paintNode();
  const f = fixture([node]);
  const snapshots: any[] = [];
  f.api.commitUndo = () => { snapshots.push(structuredClone(node.fills)); };
  const normal = f.api.variables.setBoundVariableForPaint;
  f.api.variables.setBoundVariableForPaint = (paint: any, field: string, value: any) => {
    const updated = normal(paint, field, value);
    // Force warning/reporting itself to fail, outside the usual recovery paths.
    f.source.remove = () => { throw new Error('remove failed'); };
    return updated;
  };
  const warn = console.warn;
  console.warn = () => { throw new Error('logging failed'); };
  try {
    await assert.rejects(executeMerge('keep', ['source']), /logging failed/);
  } finally {
    console.warn = warn;
  }
  assert.deepEqual(snapshots, [[solid('source')], [solid('keep')]]);
});

test('validation rejection and unsupported safe stops create no mutation undo step', async () => {
  const f = fixture([{ id: 'text', name: 'Text', type: 'TEXT', boundVariables: { fontSize: [alias('source')] } }]);
  let commits = 0;
  f.api.commitUndo = () => { commits++; };
  await assert.rejects(executeMerge('keep', ['missing']));
  await executeMerge('keep', ['source']);
  assert.equal(commits, 0);
});

test('an instance whose component set has errors is checked through its binding summary', async () => {
  const instance: any = { id: 'broken', name: 'Broken instance', type: 'INSTANCE',
    boundVariables: { componentProperties: { 'Show icon': alias('source') } },
    get componentProperties(): any { throw new Error('in get_componentProperties: Component set for node has existing errors'); } };
  fixture([instance]);
  const scan = await scanFile();
  assert.equal(scan.nodeBindings.get('source'), 1);
  assert.deepEqual(scan.unreadable, []);
  // The binding is found, and component property bindings are not safely replaceable, so merge stops untouched.
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.deletedCount, 0);
  assert.match(text(result), /componentProperties/);
});

test('a layer Figma refuses to read is listed by preview and blocks the merge', async () => {
  const unreadable: any = { id: 'bad', name: 'Bad layer', type: 'FRAME', get boundVariables(): any { throw new Error('existing errors'); } };
  const node = paintNode();
  const f = fixture([node, unreadable]);
  const scan = await scanFile();
  assert.equal(scan.nodeBindings.get('source'), 1);
  assert.equal(scan.unreadable.length, 1);
  assert.match(issueText(scan.unreadable[0]), /Bad layer.*existing errors/);
  assert.equal(scan.unreadable[0].nodeId, 'bad');
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.replacedCount, 0);
  assert.equal(result.deletedCount, 0);
  assert.deepEqual(f.removed, []);
  assert.deepEqual(node.fills, [solid('source')]);
  assert.equal(result.outcome, 'stopped');
  assert.deepEqual(result.issues.map(issue => [issue.kind, issue.nodeId]), [['unreadable', 'bad']]);
});

test('merge reuses an unchanged preview walk instead of walking the file again', async () => {
  const node = paintNode();
  fixture([node]);
  const preview = await scanFile();
  let walked = false;
  const result = await executeMerge('keep', ['source'], () => { walked = true; }, preview.inspection);
  assert.equal(walked, false);
  assert.equal(result.replacedCount, 1);
  assert.equal(result.deletedCount, 1);
  assert.deepEqual(node.fills, [solid('keep')]);
});

test('a reused preview walk still cannot hide a binding added after it', async () => {
  const node = paintNode();
  const f = fixture([node]);
  const preview = await scanFile();
  // Not in the reused walk; only the final full audit can see it.
  f.api.root.children[0].children.push({ id: 'late', name: 'Added after preview', type: 'RECTANGLE', boundVariables: { unknown: alias('source') } });
  const result = await executeMerge('keep', ['source'], undefined, preview.inspection);
  assert.equal(result.deletedCount, 0);
  assert.deepEqual(f.removed, []);
  assert.match(text(result), /Added after preview/);
});

test('layers without bindings never have their name read', async () => {
  const plain: any = { id: 'plain', type: 'RECTANGLE', boundVariables: {}, get name(): string { throw new Error('name read'); } };
  const node = paintNode();
  fixture([plain, node]);
  const scan = await scanFile();
  assert.equal(scan.nodeBindings.get('source'), 1);
  assert.match(scan.inspection.refs[0].location, /^Node "Swatch" \(node\)\.fills/);
});

test('paints, effects and layout grids are not read when the binding summary lists none', async () => {
  // A getter summary, so the fixture does not derive one by reading effects itself.
  const node: any = { id: 'n', name: 'Card', type: 'FRAME', get boundVariables() { return { width: alias('source') }; },
    get fills(): any { throw new Error('fills read'); }, get strokes(): any { throw new Error('strokes read'); },
    get effects(): any { throw new Error('effects read'); }, get layoutGrids(): any { throw new Error('grids read'); } };
  fixture([node]);
  const scan = await scanFile();
  assert.equal(scan.nodeBindings.get('source'), 1);
  assert.deepEqual(scan.unreadable, []);
});

test('a gradient listed in the summary is still read and replaced stop by stop', async () => {
  const node: any = { id: 'g', name: 'Gradient', type: 'RECTANGLE',
    fills: [{ type: 'GRADIENT_LINEAR', gradientTransform: [[1, 0, 0], [0, 1, 0]], gradientStops: [
      { position: 0, color: { r: 0, g: 0, b: 0, a: 1 }, boundVariables: { color: alias('source') } },
      { position: 1, color: { r: 1, g: 1, b: 1, a: 1 } }] }] };
  fixture([node]);
  const scan = await scanFile();
  assert.equal(scan.nodeBindings.get('source'), 1);
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.deletedCount, 1);
  assert.equal(node.fills[0].gradientStops[0].boundVariables.color.id, 'keep');
});

// B-21 / B-22: one outcome per kind of ending, with structured, linkable issues.

test('a complete merge reports its outcome, per-source counts and deleted IDs', async () => {
  const second = { ...paintNode(), id: 'second-node', fills: [solid('second')] };
  const f = fixture([paintNode(), second]);
  f.variable('second');
  const result = await executeMerge('keep', ['source', 'second']);
  assert.equal(result.outcome, 'complete');
  assert.deepEqual(result.replacedPerVariable, { source: 1, second: 1 });
  assert.deepEqual(result.deletedIds.sort(), ['second', 'source']);
  assert.deepEqual(result.issues, []);
});

test('a safe stop is "stopped" and names the layer and source of each blocker', async () => {
  fixture([{ id: 'component', name: 'Component', type: 'COMPONENT', boundVariables: {}, componentPropertyDefinitions: { 'label#1': { type: 'TEXT', defaultValue: 'Hello', boundVariables: { defaultValue: alias('source') } } } }]);
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.outcome, 'stopped');
  assert.equal(result.issues.length, 1);
  assert.deepEqual([result.issues[0].kind, result.issues[0].nodeId, result.issues[0].sourceId], ['unsupported', 'component', 'source']);
});

test('a partial merge is "incomplete", and a failed rewrite is not reported again by the audit', async () => {
  const good = { ...paintNode(), id: 'good', name: 'Good' };
  const bad = { ...paintNode(), id: 'bad', name: 'Bad', fills: [solid('second')] };
  const f = fixture([bad, good]);
  f.variable('second');
  const normal = f.api.variables.setBoundVariableForPaint;
  f.api.variables.setBoundVariableForPaint = (paint: any, field: string, value: any) => {
    if (paint.boundVariables.color.id === 'second') throw new Error('second write failed');
    return normal(paint, field, value);
  };
  const result = await executeMerge('keep', ['source', 'second']);
  assert.equal(result.outcome, 'incomplete');
  assert.deepEqual(result.issues.map(issue => [issue.kind, issue.nodeId, issue.detail]), [['rewrite', 'bad', 'second write failed']]);
  assert.deepEqual(result.deletedIds, []);
});

test('the final audit names a leftover source by name, not ID, and links its layer', async () => {
  const node = paintNode();
  const f = fixture([node]);
  const normal = f.api.variables.setBoundVariableForPaint;
  f.api.variables.setBoundVariableForPaint = (paint: any, field: string, value: any) => {
    f.api.root.children[0].children.push({ id: 'late', name: 'Late binding', type: 'RECTANGLE', boundVariables: { width: alias('source') } });
    return normal(paint, field, value);
  };
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.outcome, 'incomplete');
  const leftover = result.issues.find(issue => issue.kind === 'remaining')!;
  assert.equal(leftover.nodeId, 'late');
  assert.equal(leftover.detail, 'still uses "source"');
  assert.doesNotMatch(text(result), /Error: /);
});

test('an inspection that throws outright is refused, with nothing changed and no undo step', async () => {
  const node = paintNode();
  const f = fixture([node]);
  let commits = 0;
  f.api.commitUndo = () => { commits++; };
  f.api.getLocalPaintStyles = () => { throw new Error('styles unavailable'); };
  await assert.rejects(executeMerge('keep', ['source']), (error: unknown) => error instanceof MergeRefusedError && /Couldn’t check the whole file: styles unavailable/.test(error.message));
  assert.deepEqual(node.fills, [solid('source')]);
  assert.equal(commits, 0);
});

test('validation failures are refusals, not result screens', async () => {
  fixture();
  await assert.rejects(executeMerge('keep', ['missing']), MergeRefusedError);
  await assert.rejects(executeMerge('keep', ['keep']), MergeRefusedError);
});
