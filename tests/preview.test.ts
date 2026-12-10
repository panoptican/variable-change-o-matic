import test from 'node:test';
import assert from 'node:assert/strict';
import { previewMerge, rewriteCount, blockingIssues } from '../src/preview';
import { executeMerge } from '../src/replace';
import { ownerCandidates } from '../src/scan';
import { alias, fixture, paintNode, solid } from './fixture';

// B-17: the preview counts what the merge will rewrite, so its total matches "Replaced".

test('a layer attached to a style is counted once, through the style', async () => {
  const style = { id: 'style', type: 'PAINT', name: 'Shared', paints: [solid('source')] };
  const consumer: any = { id: 'consumer', name: 'Consumer', type: 'RECTANGLE', fillStyleId: 'style',
    get fills() { return style.paints; }, set fills(value) { this.fillStyleId = ''; style.paints = value; } };
  fixture([consumer], [style]);
  const { report } = await previewMerge('keep', ['source']);
  assert.deepEqual(report.sources.source, { nodes: 0, styles: 1, aliases: 0, blockers: [], published: false });
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.replacedCount, rewriteCount(report));
});

test('a layer whose fills are detached from its style is counted', async () => {
  const node = { ...paintNode(), fillStyleId: '' };
  fixture([node]);
  const { report } = await previewMerge('keep', ['source']);
  assert.equal(report.sources.source.nodes, 1);
});

test('an instance that inherits its main component binding is counted once', async () => {
  const main: any = { ...paintNode(), type: 'COMPONENT', id: 'main', name: 'Main' };
  const instance: any = { id: 'instance', name: 'Instance', type: 'INSTANCE', async getMainComponentAsync() { return main; },
    get fills() { return main.fills; }, set fills(value) { main.fills = value; } };
  // A sublayer of an instance: its ID names the component layer it comes from.
  const sublayer: any = { id: 'Iinstance;main', name: 'Sublayer', type: 'RECTANGLE', parent: instance,
    get fills() { return main.fills; }, set fills(value) { main.fills = value; } };
  fixture([main, instance, sublayer]);
  const { report } = await previewMerge('keep', ['source']);
  assert.equal(report.sources.source.nodes, 1);
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.replacedCount, rewriteCount(report));
});

test('an instance override bound to the source is counted as its own rewrite', async () => {
  const main: any = { ...paintNode(), type: 'COMPONENT', id: 'main', name: 'Main', fills: [solid('keep')] };
  const instance: any = { id: 'instance', name: 'Overridden', type: 'INSTANCE', async getMainComponentAsync() { return main; }, fills: [solid('source')] };
  fixture([main, instance]);
  const { report } = await previewMerge('keep', ['source']);
  assert.equal(report.sources.source.nodes, 1);
  const result = await executeMerge('keep', ['source']);
  assert.equal(result.replacedCount, 1);
});

test('aliases held by other sources are not counted; aliases in surviving variables are', async () => {
  const f = fixture();
  f.variable('second', { mode: alias('source') });
  f.variable('semantic', { mode: alias('source') });
  const { report } = await previewMerge('keep', ['source', 'second']);
  assert.equal(report.sources.source.aliases, 1);
  const result = await executeMerge('keep', ['source', 'second']);
  assert.equal(result.replacedCount, rewriteCount(report));
});

test('an instance ID walks up through nested components to the component layer', () => {
  assert.deepEqual(ownerCandidates('1:2'), []);
  assert.deepEqual(ownerCandidates('I1:5;2:3'), ['2:3']);
  assert.deepEqual(ownerCandidates('I1:5;2:7;3:4'), ['I2:7;3:4', '3:4']);
});

// B-05: the preview lists what would stop the merge, by source, before the user confirms.

test('unsupported references are listed under their source and are not counted as rewrites', async () => {
  const text = { id: 'text', name: 'Mixed text', type: 'TEXT', boundVariables: { fontSize: [alias('source')] } };
  const f = fixture([paintNode(), text]);
  f.variable('second');
  const { report } = await previewMerge('keep', ['source', 'second']);
  assert.equal(report.sources.source.nodes, 1);
  assert.deepEqual(report.sources.source.blockers.map(b => [b.kind, b.nodeId, b.sourceId]), [['unsupported', 'text', 'source']]);
  assert.deepEqual(report.sources.second.blockers, []);
  assert.equal(blockingIssues(report).length, 1);
});

test('unreadable layers block the preview as file-wide problems', async () => {
  const broken: any = { id: 'bad', name: 'Bad layer', type: 'FRAME', get boundVariables(): any { throw new Error('existing errors'); } };
  fixture([paintNode(), broken]);
  const { report } = await previewMerge('keep', ['source']);
  assert.deepEqual(report.unreadable.map(issue => [issue.kind, issue.nodeId]), [['unreadable', 'bad']]);
  assert.equal(blockingIssues(report).length, 1);
});

test('a component layer is rewritten before the instances that inherit it, wherever they are in the file', async () => {
  // A Button component holds an Icon instance whose fill override uses the source. A Button
  // instance on an earlier page inherits that override through its sublayer.
  const iconInButton: any = { ...paintNode(), id: 'iconInButton', name: 'Icon in Button', type: 'INSTANCE' };
  const button: any = { id: 'btn', name: 'Button instance', type: 'INSTANCE' };
  let overrides = 0;
  const inherited: any = { id: 'Ibtn;iconInButton', name: 'Icon', type: 'INSTANCE', parent: button,
    get fills() { return iconInButton.fills; }, set fills(value) { overrides++; iconInButton.fills = value; } };
  fixture([inherited, iconInButton]);
  const { report } = await previewMerge('keep', ['source']);
  const result = await executeMerge('keep', ['source']);
  assert.equal(report.sources.source.nodes, 1);
  assert.equal(result.replacedCount, 1);
  assert.equal(overrides, 0);
});
