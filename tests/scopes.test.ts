import test from 'node:test';
import assert from 'node:assert/strict';
import { scopeAllows } from '../src/scopes';
import { previewMerge, publishedSources } from '../src/preview';
import { executeMerge } from '../src/replace';
import { alias, fixture, paintNode, solid } from './fixture';

test('scope rules follow Figma: all scopes, an exact scope, or all fills for a fill', () => {
  assert.equal(scopeAllows(['ALL_SCOPES'], 'STROKE_COLOR'), true);
  assert.equal(scopeAllows(['ALL_FILLS'], 'FRAME_FILL'), true);
  assert.equal(scopeAllows(['ALL_FILLS'], 'STROKE_COLOR'), false);
  assert.equal(scopeAllows(['SHAPE_FILL'], 'FRAME_FILL'), false);
  assert.equal(scopeAllows([], 'WIDTH_HEIGHT'), false);
});

// B-07: refuse a pair when the keep variable's scopes don't cover where the source is used.

test('a stroke use of the source blocks merging into a fill-only keep, in preview and in merge', async () => {
  const node = { ...paintNode(), strokes: [solid('source')] };
  const f = fixture([node]);
  f.keep.scopes = ['ALL_FILLS'];
  const { report } = await previewMerge('keep', ['source']);
  const scope = report.sources.source.blockers.filter(b => b.kind === 'scope');
  assert.equal(scope.length, 1);
  assert.match(scope[0].location, /strokes\[0\]\.color/);
  assert.equal(scope[0].detail, 'Stroke isn’t one of keep’s scopes');
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.outcome, 'stopped');
  assert.deepEqual(f.removed, []);
  assert.deepEqual(node.strokes, [solid('source')]);
});

test('fills are scoped by layer kind: a frame fill needs Frame fill or All fills', async () => {
  const frame = { ...paintNode(), type: 'FRAME' };
  const f = fixture([frame]);
  f.keep.scopes = ['SHAPE_FILL'];
  const { report } = await previewMerge('keep', ['source']);
  assert.match(report.sources.source.blockers[0]?.detail ?? '', /Frame fill/);
  f.keep.scopes = ['FRAME_FILL'];
  assert.equal((await previewMerge('keep', ['source'])).report.sources.source.blockers.length, 0);
});

test('a keep variable in another collection is allowed when its scopes cover the uses', async () => {
  const f = fixture([paintNode()]);
  f.keep.variableCollectionId = 'other-collection';
  f.keep.scopes = ['SHAPE_FILL'];
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.outcome, 'complete');
});

test('aliases and paint styles are not scope-checked; Figma does not scope them', async () => {
  const f = fixture([], [{ id: 'style', type: 'PAINT', name: 'Style', paints: [solid('source')] }]);
  f.variable('semantic', { mode: alias('source') });
  f.keep.scopes = [];
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.outcome, 'complete');
});

test('scalar uses map to their scopes', async () => {
  const node = { id: 'n', name: 'Card', type: 'FRAME', boundVariables: { itemSpacing: alias('source') },
    setBoundVariable(field: string, value: any) { this.boundVariables = { ...this.boundVariables, [field]: alias(value.id) }; } };
  const f = fixture([node]);
  f.keep.resolvedType = f.source.resolvedType = 'FLOAT';
  f.keep.scopes = ['WIDTH_HEIGHT'];
  const { report } = await previewMerge('keep', ['source']);
  assert.match(report.sources.source.blockers[0].detail ?? '', /^Gap/);
});

// B-08: warn when a source is published.

test('published sources are reported, including ones with unpublished changes', async () => {
  const f = fixture();
  f.variable('second');
  f.variable('third');
  f.source.publishStatus = 'CURRENT';
  f.variables.get('second').publishStatus = 'CHANGED';
  f.variables.get('third').getPublishStatusAsync = async () => { throw new Error('not available'); };
  const { report } = await previewMerge('keep', ['source', 'second', 'third']);
  assert.deepEqual(publishedSources(report), { published: ['source', 'second'], unknown: ['third'] });
});
