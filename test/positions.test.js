import assert from 'node:assert/strict';
import { test } from 'node:test';
import { positionRoster, resolveAssignees, toggleAssignee } from '../shared/positions.js';

const members = [{ uid: 'one', name: '첫 회원' }, { uid: 'two', name: '둘째 회원' }, { uid: 'three', name: '셋째 회원' }];

test('single assignments replace or cancel, while singers can add and cancel several members', () => {
  assert.deepEqual(toggleAssignee(['one'], 'two', '피아노'), ['two']);
  assert.deepEqual(toggleAssignee(['one'], 'one', '피아노'), []);
  assert.deepEqual(toggleAssignee(['one'], 'two', '싱어'), ['one', 'two']);
  assert.deepEqual(toggleAssignee(['one', 'two'], 'one', '싱어'), ['two']);
});

test('unassigned members automatically become the congregation, including after a reset', () => {
  const entries = [
    { id: 'piano', role: '피아노', assigneeIds: ['one'], assignees: ['이전 이름'] },
    { id: 'singers', role: '싱어', assigneeIds: ['two'], assignees: [] },
    { id: 'legacy', role: '회중', assignees: ['수동 회중'] },
  ];
  const roster = positionRoster(entries, members);
  assert.deepEqual(roster[0].assignees, ['첫 회원']);
  assert.deepEqual(roster.at(-1).assignees, ['셋째 회원']);
  const cleared = entries.map((row) => ({ ...row, assigneeIds: [], assignees: [] }));
  assert.deepEqual(positionRoster(cleared, members).at(-1).memberIds, ['one', 'two', 'three']);
  assert.deepEqual(positionRoster([], members).at(-1).memberIds, ['one', 'two', 'three']);
});

test('legacy names migrate only when unambiguous; UID assignments distinguish identical names', () => {
  const duplicates = [...members, { uid: 'four', name: '첫 회원' }];
  assert.deepEqual(resolveAssignees({ assignees: ['첫 회원', '둘째 회원', '미등록 회원'] }, duplicates), {
    ids: ['two'], unresolved: ['첫 회원', '미등록 회원'],
  });
  assert.deepEqual(resolveAssignees({ assigneeIds: ['four'], assignees: ['첫 회원'] }, duplicates), { ids: ['four'], unresolved: [] });
  assert.deepEqual(resolveAssignees({ assigneeIds: ['deleted'], assignees: ['탈퇴 회원'] }, members), { ids: [], unresolved: ['탈퇴 회원'] });
  const roster = positionRoster([{ id: 'piano', role: '피아노', assigneeIds: ['four'], assignees: ['첫 회원'] }], duplicates);
  assert.ok(roster.at(-1).memberIds.includes('one'));
  assert.ok(!roster.at(-1).memberIds.includes('four'));
});
