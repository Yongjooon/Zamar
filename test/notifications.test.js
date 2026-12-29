import assert from 'node:assert/strict';
import { test } from 'node:test';
import { notificationHref, weeklyReminder } from '../shared/notifications.js';
import { notificationRecord } from '../server/notifications.js';

test('weekly reminders change once at Monday midnight in Korea, including the year boundary', () => {
  const sunday = weeklyReminder(new Date('2026-12-27T14:59:59Z'));
  assert.equal(sunday.id, 'weekly-2026-12-21');
  assert.equal(sunday.sunday, '2026-12-27');
  const monday = weeklyReminder(new Date('2026-12-27T15:00:00Z'));
  assert.equal(monday.id, 'weekly-2026-12-28');
  assert.equal(monday.sunday, '2027-01-03');
  assert.equal(new Date(monday.createdAt).toISOString(), '2026-12-27T15:00:00.000Z');
  assert.deepEqual(weeklyReminder(new Date('2027-01-02T23:00:00Z')), monday);
});

test('notification links preserve the relevant week or post and never accept an external destination', () => {
  assert.equal(notificationHref({ type: 'positions', sunday: '2027-01-03' }), '#/?week=2027-01-03');
  assert.equal(notificationHref({ type: 'songs', sunday: '2027-01-03' }), '#/setlist?week=2027-01-03');
  assert.equal(notificationHref({ type: 'comment', postId: 'abc/def?x=1' }), '#/board?post=abc%2Fdef%3Fx%3D1');
  assert.equal(notificationHref({ type: 'unknown', href: 'https://other.example' }), '#/board');
});

test('board alerts contain generic text, while a weekly reminder expires after one week', () => {
  const now = Date.parse('2026-12-27T15:00:00Z');
  const weekly = notificationRecord('positions', { sunday: '2027-01-03', createdAt: now });
  assert.equal(weekly.expiresAt.toMillis() - now, 7 * 86400000);
  for (const type of ['post', 'comment']) {
    const event = notificationRecord(type, { postId: 'example', createdAt: now, text: 'private board text', uid: 'private-user' });
    assert.ok(!JSON.stringify(event).includes('private'));
    assert.equal(event.expiresAt.toMillis() - now, 30 * 86400000);
  }
});
