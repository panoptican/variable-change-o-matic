import test from 'node:test';
import assert from 'node:assert/strict';
import { describeLocation, errorMessage, groupIssues, groupIssuesBySource, issuesAsText, type Issue } from '../src/issues';

const unsupported = (n: number): Issue => ({ kind: 'unsupported', location: `Node "Heading ${n}" (12:${n}).fontSize`, nodeId: `12:${n}` });

test('issues group by kind in a fixed order, keeping every occurrence', () => {
  const issues: Issue[] = [unsupported(1), { kind: 'unreadable', location: 'Node "Broken" (1:1)', detail: 'existing errors' }, unsupported(2), { kind: 'scope', location: 'Node "Card" (2:2).strokes[0].color' }];
  const groups = groupIssues(issues);
  assert.deepEqual(groups.map(g => g.key), ['scope', 'unsupported', 'unreadable']);
  assert.equal(groups[1].issues.length, 2);
  assert.ok(groups.every(g => g.title && g.help));
});

test('copied text lists every issue, even past what the window draws', () => {
  const issues = Array.from({ length: 250 }, (_, i) => unsupported(i));
  const text = issuesAsText('Merging a into b', issues);
  assert.match(text, /^Merging a into b\n\nCan’t be rewritten safely \(250\)/);
  assert.equal(text.split('\n').filter(line => line.startsWith('- ')).length, 250);
  assert.match(text, /- Node "Heading 249" \(12:249\)\.fontSize$/);
});

test('layer locations read as name and field; other locations pass through', () => {
  assert.deepEqual(describeLocation('Node "Card (large)" (I1:2;3:4).fills[0].color'), { name: 'Card (large)', field: 'fills[0].color' });
  assert.deepEqual(describeLocation('Node "Frame" (1:2)'), { name: 'Frame', field: '' });
  assert.deepEqual(describeLocation('Variable "semantic", mode 1:0'), { name: 'Variable "semantic", mode 1:0', field: '' });
});

test('error messages drop the "Error: " prefix', () => {
  assert.equal(errorMessage(new Error('refused')), 'refused');
  assert.equal(errorMessage('plain'), 'plain');
});

test('preview blockers group by source, in the order the sources were chosen, then file-wide problems', () => {
  const issues: Issue[] = [
    { kind: 'unsupported', location: 'Node "A" (1:1).fontSize', sourceId: 'b' },
    { kind: 'unreadable', location: 'Node "Broken" (1:2)', detail: 'existing errors' },
    { kind: 'unsupported', location: 'Node "B" (1:3).reactions', sourceId: 'a' },
    { kind: 'scope', location: 'Node "C" (1:4).strokes[0].color', sourceId: 'b' },
  ];
  const groups = groupIssuesBySource(issues, [{ id: 'a', name: 'blue-500' }, { id: 'b', name: 'accent' }]);
  assert.deepEqual(groups.map(g => [g.key, g.title, g.issues.length]), [['a', 'blue-500', 1], ['b', 'accent', 2], ['unreadable', 'Layers Figma couldn’t read', 1]]);
  assert.equal(groups[1].help, 'Not allowed by the keep variable’s scopes (1) · Can’t be rewritten safely (1)');
});
