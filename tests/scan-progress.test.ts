import test from 'node:test';
import assert from 'node:assert/strict';
import { scanFile } from '../src/scan';
import { CanceledError, type ProgressDetail } from '../src/traverse';

const alias = (id: string) => ({ type: 'VARIABLE_ALIAS', id });
const widthNode = (id: string, children?: any[]) => ({ id, name: id, type: children ? 'FRAME' : 'RECTANGLE', boundVariables: { width: alias('source') }, ...(children ? { children } : {}) });

function install(pages: any[]) {
  (globalThis as any).figma = {
    mixed: Symbol('mixed'), skipInvisibleInstanceChildren: true,
    root: { children: pages },
    loadAllPagesAsync: async () => {},
    variables: { getLocalVariablesAsync: async () => [], getLocalVariableCollectionsAsync: async () => [] },
    getLocalTextStylesAsync: async () => [], getLocalPaintStylesAsync: async () => [], getLocalEffectStylesAsync: async () => [], getLocalGridStylesAsync: async () => [],
  };
  return (globalThis as any).figma;
}

test('progress names each page while gathering, then counts layers while checking', async () => {
  install([
    { name: 'Cover', children: [widthNode('a')] },
    { name: 'Components', children: [widthNode('frame', [widthNode('b'), widthNode('c')])] },
  ]);
  const updates: { scanned: number; total: number; detail?: ProgressDetail }[] = [];
  const result = await scanFile((scanned, total, detail) => updates.push({ scanned, total, detail }));
  assert.equal(result.nodeBindings.get('source'), 4);
  const gathering = updates.filter(u => u.detail?.phase === 'collecting').map(u => u.detail!.pageName);
  assert.deepEqual(gathering, ['Cover', 'Components']);
  // The first update arrives before any layer is read, so the panel can show it at once.
  assert.equal(updates[0].detail?.phase, 'collecting');
  assert.equal(updates[0].total, 0);
  const last = updates[updates.length - 1];
  assert.deepEqual([last.scanned, last.total, last.detail?.phase, last.detail?.pageName], [4, 4, 'inspecting', 'Components']);
});

test('uses the native findAll per page with hidden instance children included', async () => {
  let flagDuringFindAll: boolean | undefined;
  const api = install([{ name: 'Page', children: [], findAll() { flagDuringFindAll = api.skipInvisibleInstanceChildren; return [widthNode('x'), widthNode('y')]; } }]);
  const result = await scanFile();
  assert.equal(result.nodeBindings.get('source'), 2);
  assert.equal(flagDuringFindAll, false);
  assert.equal(api.skipInvisibleInstanceChildren, true);
});

test('a canceled scan stops at its next yield and restores the hidden-children flag', async () => {
  const api = install([{ name: 'One', children: [widthNode('a')] }, { name: 'Two', children: [widthNode('b')] }]);
  const cancel = { canceled: false };
  const pages: string[] = [];
  await assert.rejects(
    scanFile((_s, _t, detail) => {
      if (detail) pages.push(detail.pageName);
      cancel.canceled = true;
    }, cancel),
    CanceledError,
  );
  assert.deepEqual(pages, ['One']);
  assert.equal(api.skipInvisibleInstanceChildren, true);
});

test('layers deleted after gathering are skipped instead of read', async () => {
  const gone = { ...widthNode('gone'), removed: true, get boundVariables(): any { throw new Error('read a removed node'); } };
  install([{ name: 'Page', children: [widthNode('kept'), gone] }]);
  const result = await scanFile();
  assert.equal(result.nodeBindings.get('source'), 1);
});
