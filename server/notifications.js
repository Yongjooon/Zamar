import { createHash } from 'node:crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { DAY_MS, NOTIFICATION_ID, NOTIFICATION_LIMIT, notificationHref, weeklyReminder } from '../shared/notifications.js';
import { HttpError } from './http.js';

export function bumpNotificationVersion(writer, db) {
  writer.set(db.collection('notificationMeta').doc('feed'), { revision: FieldValue.increment(1) }, { merge: true });
}

// Scope the anonymous author marker to a single event; never return it to clients.
export function notificationActorKey(id, uid) {
  return createHash('sha256').update(id + ':' + uid).digest('hex');
}

export function isOwnNotification(event, uid) {
  return Boolean(event.actorKey && event.actorKey === notificationActorKey(event.id, uid));
}

export function notificationRecord(type, { sunday = '', postId = '', createdAt = Date.now(), actorKey = '' } = {}) {
  const date = sunday ? `${Number(sunday.slice(5, 7))}월 ${Number(sunday.slice(8))}일` : '';
  const copy = {
    positions: [`${date} 포지션을 확인해 주세요`, '이번 주 섬기는 자리와 함께하는 팀원을 확인하세요.'],
    songs: [`${date} 찬양 목록이 올라왔어요`, '예배 전에 찬양 목록과 연습 영상을 확인해 주세요.'],
    post: ['새 익명 글이 올라왔어요', '팀원이 나눈 이야기를 확인해 보세요.'],
    comment: ['새 댓글이 올라왔어요', '익명 게시판에 새로운 댓글이 등록되었어요.'],
  }[type];
  if (!copy) throw new Error('Unknown notification type');
  return {
    type, title: copy[0], body: copy[1], sunday, postId,
    ...(actorKey ? { actorKey } : {}),
    createdAt: Timestamp.fromMillis(createdAt),
    expiresAt: Timestamp.fromMillis(createdAt + (type === 'positions' ? 7 : 30) * DAY_MS),
    pushState: 'pending',
  };
}

export async function ensureWeeklyReminder(db, now = new Date()) {
  const reminder = weeklyReminder(now);
  try {
    const batch = db.batch();
    batch.create(db.collection('notificationEvents').doc(reminder.id), notificationRecord('positions', reminder));
    bumpNotificationVersion(batch, db);
    await batch.commit();
  } catch (error) {
    if (error.code !== 6 && error.code !== 'already-exists') throw error;
  }
  return reminder.id;
}

async function recentEvents(db, now) {
  const snapshot = await db.collection('notificationEvents').orderBy('createdAt', 'desc').limit(NOTIFICATION_LIMIT).get();
  return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() })).filter((event) => event.expiresAt.toMillis() > now.getTime())
    .sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis());
}

export async function listNotifications(db, uid, now = new Date(), previousVersion) {
  await ensureWeeklyReminder(db, now);
  const [metadata, receipt] = await Promise.all([
    db.collection('notificationMeta').doc('feed').get(), db.collection('notificationReceipts').doc(uid).get(),
  ]);
  const version = `${metadata.data()?.revision ?? 0}:${receipt.data()?.revision ?? 0}`;
  if (previousVersion === version) return { unchanged: true, version };
  const events = await recentEvents(db, now);
  const states = receipt.data()?.states ?? {};
  const notifications = events.filter((event) => !isOwnNotification(event, uid) && !states[event.id]?.deleted).map((event) => ({
    id: event.id, type: event.type, title: event.title, body: event.body,
    sunday: event.sunday, postId: event.postId,
    href: notificationHref(event), createdAt: event.createdAt.toMillis(), expiresAt: event.expiresAt.toMillis(),
    read: states[event.id]?.read === true,
  }));
  return { notifications, unreadCount: notifications.filter((item) => !item.read).length, version };
}

export async function updateNotifications(db, uid, { action, id } = {}, now = new Date()) {
  if (!['read', 'readAll', 'delete', 'deleteAll'].includes(action)
    || (!action.endsWith('All') && (typeof id !== 'string' || !NOTIFICATION_ID.test(id)))) {
    throw new HttpError(400, '올바른 알림을 선택해 주세요.');
  }
  const events = action.endsWith('All') ? await recentEvents(db, now) : await (async () => {
    const event = await db.collection('notificationEvents').doc(id).get();
    if (!event.exists || event.data().expiresAt.toMillis() <= now.getTime() || isOwnNotification({ id, ...event.data() }, uid)) {
      throw new HttpError(404, '삭제되었거나 보관 기간이 지난 알림입니다.');
    }
    return [{ id, ...event.data() }];
  })();
  const ref = db.collection('notificationReceipts').doc(uid);
  await db.runTransaction(async (transaction) => {
    const receipt = (await transaction.get(ref)).data();
    const states = { ...(receipt?.states ?? {}) };
    for (const event of events.filter((event) => !isOwnNotification(event, uid))) {
      states[event.id] = {
        ...states[event.id], createdAt: event.createdAt.toMillis(),
        ...(action.startsWith('delete') ? { deleted: true } : { read: true }),
      };
    }
    const retained = Object.entries(states).filter(([, value]) => value.createdAt > now.getTime() - 30 * DAY_MS)
      .sort((a, b) => b[1].createdAt - a[1].createdAt).slice(0, 1000);
    transaction.set(ref, { states: Object.fromEntries(retained), revision: (receipt?.revision ?? 0) + 1 });
  });
  return { ok: true };
}

export async function pruneNotifications(db, now = new Date()) {
  const snapshot = await db.collection('notificationEvents').where('expiresAt', '<=', Timestamp.fromDate(now)).limit(200).get();
  if (!snapshot.empty) {
    const batch = db.batch();
    snapshot.docs.forEach((doc) => batch.delete(doc.ref));
    bumpNotificationVersion(batch, db);
    await batch.commit();
  }
  return snapshot.size;
}
