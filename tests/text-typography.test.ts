import test from 'node:test';
import assert from 'node:assert/strict';
import { executeMerge } from '../src/replace';
import { previewMerge } from '../src/preview';
import { alias, fixture, textNode } from './fixture';

const numbers = (f: ReturnType<typeof fixture>) => { f.keep.resolvedType = f.source.resolvedType = 'FLOAT'; };

// B-02: whole-layer typography is rewritten; mixed ranges still stop safely.

test('a font size bound across the whole text is rewritten and verified', async () => {
  const text = textNode('t', 'fontSize', [{ length: 11, variable: 'source' }]);
  const f = fixture([text]);
  numbers(f);
  const { report } = await previewMerge('keep', ['source']);
  assert.deepEqual([report.sources.source.nodes, report.sources.source.blockers.length], [1, 0]);
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.outcome, 'complete');
  assert.equal(result.replacedCount, 1);
  assert.deepEqual(text.ranges, [{ length: 11, variable: 'keep' }]);
  assert.deepEqual(f.removed, ['source']);
  assert.ok(f.api.loadedFonts.includes('Inter Regular'));
});

test('every typography field is handled the same way', async () => {
  for (const field of ['fontFamily', 'fontStyle', 'fontWeight', 'lineHeight', 'letterSpacing', 'paragraphSpacing', 'paragraphIndent']) {
    const text = textNode('t', field, [{ length: 4, variable: 'source' }]);
    const f = fixture([text]);
    f.keep.resolvedType = f.source.resolvedType = field === 'fontFamily' || field === 'fontStyle' ? 'STRING' : 'FLOAT';
    f.keep.valuesByMode = f.source.valuesByMode = { mode: field === 'fontFamily' ? 'Inter' : field === 'fontStyle' ? 'Regular' : 4 };
    const result = await executeMerge('keep', ['source']);
    assert.equal(result.outcome, 'complete', field);
  }
});

test('part of the text bound, the rest unbound, stops before any write', async () => {
  const text = textNode('t', 'fontSize', [{ length: 5, variable: 'source' }, { length: 6 }]);
  const f = fixture([text]);
  numbers(f);
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.outcome, 'stopped');
  assert.equal(result.issues[0].kind, 'unsupported');
  assert.match(result.issues[0].detail ?? '', /Only part of the text/);
  assert.equal(result.issues[0].nodeId, 't');
  assert.deepEqual(f.removed, []);
});

test('two variables across the text stop safely, under each source', async () => {
  const text = textNode('t', 'fontSize', [{ length: 5, variable: 'source' }, { length: 6, variable: 'second' }]);
  const f = fixture([text]);
  numbers(f);
  f.variable('second').resolvedType = 'FLOAT';
  const { report } = await previewMerge('keep', ['source', 'second']);
  assert.equal(report.sources.source.blockers.length, 1);
  assert.equal(report.sources.second.blockers.length, 1);
  const result = await executeMerge('keep', ['source', 'second']);
  assert.equal(result.outcome, 'stopped');
  assert.equal(text.ranges.length, 2);
});

test('a missing font is a font problem, found by the preview', async () => {
  const text = textNode('t', 'fontSize', [{ length: 3, variable: 'source' }], { hasMissingFont: true });
  const f = fixture([text]);
  numbers(f);
  const { report } = await previewMerge('keep', ['source']);
  assert.equal(report.sources.source.blockers[0].kind, 'font');
  assert.equal((await executeMerge('keep', ['source'])).outcome, 'stopped');
});

test('a font that fails to load stops the merge before anything is written', async () => {
  const text = textNode('t', 'fontSize', [{ length: 3, variable: 'source' }]);
  const other = textNode('u', 'fontSize', [{ length: 3, variable: 'source' }], { fonts: [{ family: 'Brand Sans', style: 'Bold' }] });
  const f = fixture([text, other]);
  numbers(f);
  f.api.missingFonts.add('Brand Sans Bold');
  let commits = 0;
  f.api.commitUndo = () => { commits++; };
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.outcome, 'stopped');
  assert.deepEqual(result.issues.map(i => [i.kind, i.nodeId]), [['font', 'u']]);
  assert.deepEqual(text.ranges, [{ length: 3, variable: 'source' }]);
  assert.equal(commits, 0);
});

test('a family binding also loads the font the keep variable switches the text to', async () => {
  const text = textNode('t', 'fontFamily', [{ length: 3, variable: 'source' }]);
  const f = fixture([text]);
  f.keep.resolvedType = f.source.resolvedType = 'STRING';
  f.keep.valuesByMode = { mode: 'Brand Sans' };
  f.api.missingFonts.add('Brand Sans Regular');
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.outcome, 'stopped');
  assert.match(result.issues[0].detail ?? '', /Brand Sans Regular/);
});

test('empty text stops safely', async () => {
  const text = textNode('t', 'fontSize', [{ length: 0, variable: 'source' }]);
  // An empty layer still reports its binding.
  Object.defineProperty(text, 'boundVariables', { get: () => ({ fontSize: [alias('source')] }) });
  const f = fixture([text]);
  numbers(f);
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.outcome, 'stopped');
  assert.match(result.issues[0].detail ?? '', /empty/);
});

test('text that changes to mixed ranges after the check is reported, not overwritten', async () => {
  const text = textNode('t', 'fontSize', [{ length: 4, variable: 'source' }]);
  const f = fixture([text]);
  numbers(f);
  const load = f.api.loadFontAsync.bind(f.api);
  f.api.loadFontAsync = async (font: any) => { text.ranges = [{ length: 2, variable: 'source' }, { length: 2 }]; return load(font); };
  const result = await executeMerge('keep', ['source']);
  // Caught on the re-read before writing, so nothing changed.
  assert.equal(result.outcome, 'stopped');
  assert.deepEqual([result.issues[0].kind, result.issues[0].detail], ['rewrite', 'The binding changed after the file was checked']);
  assert.deepEqual(text.ranges, [{ length: 2, variable: 'source' }, { length: 2 }]);
  assert.deepEqual(f.removed, []);
});

test('a font size scope is required of the keep variable', async () => {
  const text = textNode('t', 'fontSize', [{ length: 3, variable: 'source' }]);
  const f = fixture([text]);
  numbers(f);
  f.keep.scopes = ['WIDTH_HEIGHT'];
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.outcome, 'stopped');
  assert.match(result.issues[0].detail ?? '', /Font size/);
});

// Found in review: weight changes, text styles and text content also need fonts loaded.

test('a weight binding that changes weight loads every style of the text’s family first', async () => {
  const text = textNode('t', 'fontWeight', [{ length: 3, variable: 'source' }]);
  const f = fixture([text]);
  numbers(f);
  f.source.valuesByMode = { mode: 400 };
  f.keep.valuesByMode = { mode: 700 };
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.outcome, 'complete');
  assert.ok(f.api.loadedFonts.includes('Inter Bold'));
  assert.ok(!f.api.loadedFonts.includes('Roboto Regular'));
});

test('a weight binding with the same weight loads only the text’s own fonts', async () => {
  const text = textNode('t', 'fontWeight', [{ length: 3, variable: 'source' }]);
  const f = fixture([text]);
  numbers(f);
  f.source.valuesByMode = f.keep.valuesByMode = { mode: 400 };
  await executeMerge('keep', ['source']);
  assert.equal(f.api.fontLists, 0);
});

test('a weight change whose fonts won’t load stops before anything is written', async () => {
  const text = textNode('t', 'fontWeight', [{ length: 3, variable: 'source' }]);
  const other = textNode('u', 'fontSize', [{ length: 3, variable: 'second' }]);
  const f = fixture([other, text]);
  numbers(f);
  f.variable('second').resolvedType = 'FLOAT';
  f.source.valuesByMode = { mode: 400 };
  f.keep.valuesByMode = { mode: 700 };
  f.api.missingFonts.add('Inter Bold');
  const result = await executeMerge('keep', ['second', 'source']);
  assert.equal(result.outcome, 'stopped');
  assert.equal(result.issues[0].kind, 'font');
  assert.deepEqual(other.ranges, [{ length: 3, variable: 'second' }]);
});

test('a text style binding loads the style’s font before it is rewritten', async () => {
  const loadedBeforeWrite: boolean[] = [];
  const style: any = { id: 'ts', type: 'TEXT', name: 'Body', fontName: { family: 'Roboto', style: 'Regular' },
    boundVariables: { fontSize: alias('source') },
    setBoundVariable(field: string, variable: any) {
      loadedBeforeWrite.push(((globalThis as any).figma.loadedFonts as string[]).includes('Roboto Regular'));
      this.boundVariables = { ...this.boundVariables, [field]: alias(variable.id) };
    } };
  const f = fixture([], [style]);
  numbers(f);
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.outcome, 'complete');
  assert.deepEqual(loadedBeforeWrite, [true]);
});

test('a text content binding loads the layer’s fonts before it is rewritten', async () => {
  const node: any = textNode('t', 'fontSize', [{ length: 5 }]);
  Object.defineProperty(node, 'boundVariables', { get: () => ({ characters: node.content }) });
  node.content = alias('source');
  node.setBoundVariable = (field: string, variable: any) => {
    if (!(globalThis as any).figma.loadedFonts.includes('Inter Regular')) throw new Error('unloaded font');
    node.content = alias(variable.id);
  };
  const f = fixture([node]);
  f.keep.resolvedType = f.source.resolvedType = 'STRING';
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.outcome, 'complete');
  assert.equal(node.content.id, 'keep');
});

test('text partly on a text style stops at the check', async () => {
  const f = fixture();
  const text = textNode('t', 'fontSize', [{ length: 4, variable: 'source' }], { textStyleId: (globalThis as any).figma.mixed });
  f.api.root.children[0].children.push(text);
  numbers(f);
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.outcome, 'stopped');
  assert.match(result.issues[0].detail ?? '', /different text styles/);
});
