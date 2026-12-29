import assert from 'node:assert/strict';
import { test } from 'node:test';
import { notificationHref, weeklyReminder } from '../shared/notifications.js';
import { isOwnNotification, notificationActorKey, notificationRecord } from '../server/notifications.js';
import { pushMessage, showPushMessage } from '../shared/push-message.js';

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

test('anonymous notification authors are scoped to one event and only exclude that author', () => {
  const id = 'post-example';
  const event = { id, ...notificationRecord('post', { actorKey: notificationActorKey(id, 'member') }) };
  assert.equal(isOwnNotification(event, 'member'), true);
  assert.equal(isOwnNotification(event, 'another-member'), false);
  assert.equal(isOwnNotification({ ...event, id: 'another-event' }, 'member'), false);
  assert.equal(isOwnNotification({ id, ...notificationRecord('songs') }, 'member'), false);
  assert.ok(!JSON.stringify(event).includes('member'));
});

test('foreground and data-only background pushes display through the worker with safe click links', async () => {
  const payload = { data: { title: '새 알림', body: '내용', notificationId: 'post-example', href: '#/board?post=example' } };
  const shown = [];
  await showPushMessage({ showNotification: async (...args) => shown.push(args) }, payload);
  assert.deepEqual(shown, [['새 알림', {
    body: '내용', icon: '/zamar-192.png', tag: 'post-example', data: { href: '#/board?post=example' },
  }]]);
  assert.equal(pushMessage({ data: { href: 'https://other.example' } }).options.data.href, '#/');
  assert.equal(pushMessage({ notification: { title: '알림' } }).title, '알림');
  assert.throws(() => showPushMessage(null, payload), /연결/);
});
