import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileSelection } from '../src/ui/selection';
import type { PluginCollection, PluginVariable } from '../src/types';

const variable = (id: string, name = id, resolvedType: PluginVariable['resolvedType'] = 'COLOR'): PluginVariable =>
  ({ id, name, resolvedType, collectionId: 'c', collectionName: 'Tokens', values: [], resolvedValue: null, colorHex: null });
const file = (...variables: PluginVariable[]): PluginCollection[] => [{ id: 'c', name: 'Tokens', modes: [], variables }];

test('fresh names replace stale ones and missing sources are dropped by name', () => {
  const result = reconcileSelection({ keep: variable('k', 'old keep'), sources: [variable('a'), variable('b', 'gone')] }, file(variable('k', 'renamed keep'), variable('a')));
  assert.equal(result.keep?.name, 'renamed keep');
  assert.deepEqual(result.sources.map(s => s.id), ['a']);
  assert.deepEqual(result.dropped, ['gone']);
});

test('a missing keep variable clears the sources chosen for it', () => {
  const result = reconcileSelection({ keep: variable('k', 'primary'), sources: [variable('a')] }, file(variable('a')));
  assert.equal(result.keep, null);
  assert.deepEqual(result.sources, []);
  assert.deepEqual(result.dropped, ['primary']);
});

test('a source whose type changed away from the keep type is not kept', () => {
  const result = reconcileSelection({ keep: variable('k'), sources: [variable('a')] }, file(variable('k'), variable('a', 'a', 'FLOAT')));
  assert.deepEqual(result.sources, []);
});
