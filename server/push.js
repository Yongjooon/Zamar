import { createHash } from 'node:crypto';
import { getFirebaseAdmin } from './firebase-admin.js';
import { HttpError } from './http.js';
import { notificationHref } from '../shared/notifications.js';

function tokenId(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_:.-]{20,4096}$/.test(token)) {
    throw new HttpError(400, '유효한 푸시 알림 등록 정보가 아닙니다.');
  }
  return createHash('sha256').update(token).digest('hex');
}

export async function registerPush(db, uid, token) {
  await db.collection('pushSubscriptions').doc(tokenId(token)).set({ uid, token, updatedAt: Date.now() });
  return { ok: true };
}

export async function unregisterPush(db, uid, token) {
  const ref = db.collection('pushSubscriptions').doc(tokenId(token));
  await db.runTransaction(async (transaction) => {
    const record = (await transaction.get(ref)).data();
    if (record?.uid === uid) transaction.delete(ref);
  });
  return { ok: true };
}

function publicOrigin() {
  const value = process.env.ZAMAR_PUBLIC_URL
    || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL : '');
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.origin : null;
  } catch { return null; }
}

export async function dispatchNotification(db, id, options = {}) {
  const ref = db.collection('notificationEvents').doc(id);
  let claimed;
  try { claimed = await db.runTransaction(async (transaction) => {
    const event = (await transaction.get(ref)).data();
    if (!event || event.pushState === 'sent' || event.expiresAt.toMillis() <= Date.now()
      || (event.pushState === 'sending' && event.pushLeaseUntil > Date.now())) return null;
    transaction.update(ref, { pushState: 'sending', pushLeaseUntil: Date.now() + 60000 });
    return event;
  }); } catch (error) {
    console.error('Push delivery claim deferred', error.code ?? error.name);
    return;
  }
  if (!claimed) return;
  try {
    const subscriptions = await db.collection('pushSubscriptions').get();
    const previous = new Set(claimed.pushSentTo ?? []);
    const candidates = subscriptions.docs.filter((doc) => !previous.has(doc.id));
    const uids = [...new Set(candidates.map((doc) => doc.data().uid))];
    const profiles = uids.length ? await db.getAll(...uids.map((uid) => db.collection('users').doc(uid))) : [];
    const active = new Set(profiles.filter((doc) => doc.data()?.status === 'active').map((doc) => doc.id));
    const devices = candidates.filter((doc) => active.has(doc.data().uid));
    const origin = options.origin ?? publicOrigin();
    if (devices.length && !origin) {
      await ref.update({ pushState: 'pending' });
      return;
    }
    let failed = false;
    const messaging = options.messaging ?? (devices.length ? getFirebaseAdmin().messaging : null);
    for (let offset = 0; offset < devices.length; offset += 500) {
      const group = devices.slice(offset, offset + 500);
      const target = notificationHref(claimed);
      const href = target + (target.includes('?') ? '&' : '?') + 'notice=' + encodeURIComponent(id);
      const result = await messaging.sendEachForMulticast({
        tokens: group.map((doc) => doc.data().token),
        data: { notificationId: id, title: claimed.title, body: claimed.body, href },
        webpush: {
          headers: { TTL: '86400' },
          notification: { title: claimed.title, body: claimed.body, icon: origin + '/zamar-192.png', tag: id },
          fcmOptions: { link: origin + '/' + href },
        },
      });
      for (const [index, response] of result.responses.entries()) {
        if (response.success) previous.add(group[index].id);
        else if (response.error?.code === 'messaging/registration-token-not-registered') {
          await group[index].ref.delete();
        } else failed = true;
      }
      await ref.update({ pushSentTo: [...previous] });
    }
    await ref.update({ pushState: failed ? 'pending' : 'sent', pushSentTo: [...previous], pushLeaseUntil: 0 });
  } catch (error) {
    await ref.update({ pushState: 'pending', pushLeaseUntil: 0 }).catch(() => {});
    // Delivery is retried by the scheduled job; the user's saved content remains successful.
    console.error('Push delivery deferred', error.code ?? error.name);
  }
}

export async function dispatchPendingNotifications(db) {
  const [pending, interrupted] = await Promise.all([
    db.collection('notificationEvents').where('pushState', '==', 'pending').limit(20).get(),
    db.collection('notificationEvents').where('pushState', '==', 'sending').limit(20).get(),
  ]);
  const deadline = Date.now() + 12000;
  for (const doc of [...pending.docs, ...interrupted.docs]) {
    if (Date.now() >= deadline) break;
    await dispatchNotification(db, doc.id);
  }
}
