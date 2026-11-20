import test from 'node:test';
import assert from 'node:assert/strict';
import { affectsReferences } from '../src/changes';

const node = { id: '1:1' } as any;
const change = (properties: string[]) => ({ type: 'PROPERTY_CHANGE', id: '1:1', origin: 'REMOTE', node, properties }) as any;

// B-06: changes that can change what a preview counted mark it out of date; others don't.

test('binding-capable properties, style IDs and component properties count', () => {
  for (const property of ['fills', 'strokes', 'effects', 'width', 'fontSize', 'fillStyleId', 'textStyleId', 'componentProperties', 'reactions', 'characters']) {
    assert.equal(affectsReferences(change([property])), true, property);
  }
});

test('moving, renaming and locking a layer do not', () => {
  assert.equal(affectsReferences(change(['x', 'y', 'relativeTransform'])), false);
  assert.equal(affectsReferences(change(['name', 'locked', 'expanded', 'pluginData'])), false);
});

test('new and deleted layers and style edits always count', () => {
  for (const type of ['CREATE', 'DELETE', 'STYLE_CREATE', 'STYLE_DELETE', 'STYLE_PROPERTY_CHANGE']) {
    assert.equal(affectsReferences({ type, id: '1:1', origin: 'LOCAL' } as any), true, type);
  }
});
