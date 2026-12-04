import test from 'node:test';
import assert from 'node:assert/strict';
import { executeMerge, MergeRefusedError } from '../src/replace';
import { createRecord, markSeen, readRecord, RECORD_ISSUES, saveCheckpoint, saveRecord, unseenRecord } from '../src/last-merge';
import { mergeConfirmation } from '../src/ui/confirm-copy';
import type { PreviewReport } from '../src/preview';
import { alias, fixture, paintNode, solid } from './fixture';

// B-09: a version is saved after every check and before the first write.

test('the checkpoint runs after the checks pass and before the first write', async () => {
  const node = paintNode();
  const f = fixture([node]);
  const events: string[] = [];
  f.api.commitUndo = () => { events.push('undo step'); };
  const result = await executeMerge('keep', ['source'], undefined, undefined, {
    beforeWrite: async () => { events.push(`checkpoint, fill still ${node.fills[0].boundVariables.color.id}`); },
  });
  assert.equal(result.outcome, 'complete');
  assert.deepEqual(events, ['checkpoint, fill still source', 'undo step', 'undo step']);
});

test('a safe stop saves no version', async () => {
  fixture([{ id: 'text', name: 'Text', type: 'TEXT', boundVariables: { fontSize: [alias('source')] } }]);
  let saved = 0;
  const result = await executeMerge('keep', ['source'], undefined, undefined, { beforeWrite: async () => { saved++; } });
  assert.equal(result.outcome, 'stopped');
  assert.equal(saved, 0);
});

test('a version that cannot be saved refuses the merge with nothing changed', async () => {
  const node = paintNode();
  const f = fixture([node]);
  f.api.saveVersionHistoryAsync = async () => { throw new Error('version history unavailable'); };
  let commits = 0;
  f.api.commitUndo = () => { commits++; };
  await assert.rejects(
    executeMerge('keep', ['source'], undefined, undefined, { beforeWrite: () => saveCheckpoint('keep', ['source']) }),
    (error: unknown) => error instanceof MergeRefusedError && /Couldn’t save a version.*version history unavailable.*Nothing changed/.test(error.message),
  );
  assert.deepEqual(node.fills, [solid('source')]);
  assert.equal(commits, 0);
});

test('the checkpoint is titled and described for the merge', async () => {
  const f = fixture();
  await saveCheckpoint('color/brand/primary', ['blue-500', 'accent']);
  assert.deepEqual(f.api.versions, ['Before merging into color/brand/primary']);
});

test('a variable deleted while the version saves is refused before writing', async () => {
  const node = paintNode();
  const f = fixture([node]);
  await assert.rejects(executeMerge('keep', ['source'], undefined, undefined, { beforeWrite: async () => { f.variables.delete('keep'); } }), MergeRefusedError);
  assert.deepEqual(node.fills, [solid('source')]);
});

// B-09: the last result is kept in the file, inside the merge's undo step.

test('the result is recorded inside the undo step, after the outcome is known', async () => {
  const f = fixture([paintNode()]);
  const events: string[] = [];
  f.api.commitUndo = () => { events.push('undo step'); };
  await executeMerge('keep', ['source'], undefined, undefined, {
    onFinished: (result) => { events.push(`record ${result.outcome}`); saveRecord(createRecord({ id: 'keep', name: 'keep' }, [{ id: 'source', name: 'source' }], result)); },
  });
  assert.deepEqual(events, ['undo step', 'record complete', 'undo step']);
  assert.equal(readRecord()?.result.deletedIds[0], 'source');
});

test('a failing record never fails the merge', async () => {
  fixture([paintNode()]);
  const result = await executeMerge('keep', ['source'], undefined, undefined, { onFinished: () => { throw new Error('plugin data full'); } });
  assert.equal(result.outcome, 'complete');
});

test('a record keeps the first issues and the full count', () => {
  const issues = Array.from({ length: 250 }, (_, i) => ({ kind: 'rewrite' as const, location: `Node "n${i}" (1:${i})` }));
  const record = createRecord({ id: 'k', name: 'k' }, [], { outcome: 'incomplete', replacedCount: 1, replacedPerVariable: {}, deletedCount: 0, deletedIds: [], issues }, new Date('2026-11-20T10:00:00Z'));
  assert.equal(record.result.issues.length, RECORD_ISSUES);
  assert.equal(record.issueCount, 250);
  assert.equal(record.at, '2026-11-20T10:00:00.000Z');
});

test('a record is offered once per person, until marked seen', async () => {
  const f = fixture();
  saveRecord(createRecord({ id: 'k', name: 'k' }, [], { outcome: 'complete', replacedCount: 0, replacedPerVariable: {}, deletedCount: 0, deletedIds: [], issues: [] }));
  const record = await unseenRecord();
  assert.ok(record);
  await markSeen(record!.id);
  assert.equal(await unseenRecord(), null);
  f.api.root.setPluginData('lastMerge', '{not json');
  assert.equal(readRecord(), null);
});

// B-03: every merge that deletes a variable is confirmed.

const report = (sources: PreviewReport['sources']): PreviewReport => ({ sources, unreadable: [] });

test('a one-source merge with no references still gets a confirmation', () => {
  const copy = mergeConfirmation({ id: 'k', name: 'primary' }, [{ id: 'a', name: 'blue-500' }], report({ a: { nodes: 0, styles: 0, aliases: 0, blockers: [], published: false } }));
  assert.equal(copy.title, 'Merge and delete 1 variable?');
  assert.equal(copy.message, '0 references will move to primary, then blue-500 is deleted. A version is saved to the file’s history first.');
});

test('the confirmation counts rewrites and names published sources', () => {
  const copy = mergeConfirmation({ id: 'k', name: 'primary' }, [{ id: 'a', name: 'blue-500' }, { id: 'b', name: 'accent' }], report({
    a: { nodes: 18, styles: 2, aliases: 1, blockers: [], published: true },
    b: { nodes: 6, styles: 0, aliases: 0, blockers: [], published: false },
  }));
  assert.equal(copy.title, 'Merge and delete 2 variables?');
  assert.match(copy.message, /^27 references will move to primary, then blue-500, accent are deleted\./);
  assert.match(copy.message, /blue-500 is published from this library; files that use it lose it once you publish the update\.$/);
});

test('a stop found after the undo step began writes no record', async () => {
  // Found in review: the binding changes while the version saves, so the re-read stops the
  // merge before any write. The previous record must be left as it was.
  const node = paintNode();
  const f = fixture([node]);
  saveRecord(createRecord({ id: 'k', name: 'k' }, [], { outcome: 'complete', replacedCount: 0, replacedPerVariable: {}, deletedCount: 0, deletedIds: [], issues: [] }));
  const before = f.api.root.getPluginData('lastMerge');
  let recorded = 0;
  const result = await executeMerge('keep', ['source'], undefined, undefined, {
    beforeWrite: async () => { node.fills = [solid('other')]; f.variable('other'); },
    onFinished: () => { recorded++; },
  });
  assert.equal(result.outcome, 'stopped');
  assert.equal(recorded, 0);
  assert.equal(f.api.root.getPluginData('lastMerge'), before);
});
