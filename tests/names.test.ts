import test from 'node:test';
import assert from 'node:assert/strict';
import { nameList, splitName } from '../src/ui/names';

test('a variable name reads leaf first, with its group apart', () => {
  assert.deepEqual(splitName('color/brand/primary'), { group: 'color/brand', leaf: 'primary' });
  assert.deepEqual(splitName('accent'), { group: '', leaf: 'accent' });
});

test('names in a sentence stay short', () => {
  assert.equal(nameList(['a']), 'a');
  assert.equal(nameList(['a', 'b']), 'a and b');
  assert.equal(nameList(['a', 'b', 'c', 'd']), 'a, b and 2 more');
});
