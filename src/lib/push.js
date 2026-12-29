import { deleteToken, getMessaging, getToken, isSupported, onMessage } from 'firebase/messaging';
import { firebaseApp } from './firebase.js';
import { apiRequest } from './session.js';
import { showPushMessage } from '../../shared/push-message.js';

const storageKey = (uid) => 'zamar.push.' + uid;
export const pushConfigured = Boolean(import.meta.env.VITE_FIREBASE_VAPID_KEY && import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID);

export function savedPushToken(uid) {
  try { return localStorage.getItem(storageKey(uid)); } catch { return null; }
}

function saveToken(uid, token) {
  try {
    if (token) localStorage.setItem(storageKey(uid), token);
    else localStorage.removeItem(storageKey(uid));
  } catch { /* Browser storage may be unavailable. */ }
}

export async function enablePush(uid) {
  if (!pushConfigured) throw new Error('푸시 알림 연결 설정이 아직 준비되지 않았어요. 관리자에게 문의해 주세요.');
  if (!('Notification' in window) || !('serviceWorker' in navigator)) {
    throw new Error('이 브라우저에서는 푸시를 지원하지 않아요. iPhone은 홈 화면에 앱을 추가한 뒤 열어 주세요.');
  }
  // Request synchronously from the user's button click, before other asynchronous work.
  const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (permission !== 'granted') throw new Error('브라우저 설정에서 이 사이트의 알림을 허용해 주세요.');
  if (!await isSupported()) throw new Error('푸시를 사용할 수 없는 브라우저예요. iPhone은 홈 화면에 설치한 앱에서 열어 주세요.');
  const registration = await navigator.serviceWorker.register(
    import.meta.env.DEV ? '/src/firebase-messaging-sw.js' : '/firebase-messaging-sw.js',
    { type: 'module', scope: import.meta.env.DEV ? '/src/' : '/' },
  );
  if (!registration.active) await new Promise((resolve, reject) => {
    const worker = registration.installing ?? registration.waiting;
    if (!worker) return reject(new Error('푸시 알림을 준비하지 못했어요. 다시 시도해 주세요.'));
    const timer = setTimeout(() => reject(new Error('푸시 알림 준비 시간이 초과되었어요. 다시 시도해 주세요.')), 15000);
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated') { clearTimeout(timer); resolve(); }
      if (worker.state === 'redundant') { clearTimeout(timer); reject(new Error('푸시 알림을 준비하지 못했어요.')); }
    });
  });
  const token = await getToken(getMessaging(firebaseApp), { vapidKey: import.meta.env.VITE_FIREBASE_VAPID_KEY, serviceWorkerRegistration: registration });
  if (!token) throw new Error('푸시 알림을 등록하지 못했어요. 다시 시도해 주세요.');
  await apiRequest('/api/push', { method: 'POST', authorized: true, data: { token } });
  saveToken(uid, token);
  return token;
}

export async function disablePush(uid) {
  const token = savedPushToken(uid);
  if (!token) return;
  const results = await Promise.allSettled([
    apiRequest('/api/push', { method: 'DELETE', authorized: true, data: { token } }),
    isSupported().then((supported) => supported && deleteToken(getMessaging(firebaseApp))),
  ]);
  if (results.every((result) => result.status === 'rejected')) throw new Error('푸시 알림을 해제하지 못했어요. 연결을 확인해 주세요.');
  saveToken(uid, null);
}

export async function subscribeForeground(uid, onNotification) {
  if (!pushConfigured || !savedPushToken(uid) || !await isSupported()) return () => {};
  if (Notification.permission !== 'granted') { saveToken(uid, null); return () => {}; }
  const unsubscribe = onMessage(getMessaging(firebaseApp), async (payload) => {
    onNotification();
    try {
      const registration = await navigator.serviceWorker.getRegistration(import.meta.env.DEV ? '/src/' : '/');
      await showPushMessage(registration, payload);
      window.dispatchEvent(new CustomEvent('zamar:push-status', { detail: { uid, message: '이 기기에서 푸시를 수신했어요.' } }));
    } catch (error) {
      window.dispatchEvent(new CustomEvent('zamar:push-status', { detail: { uid, error: error.message } }));
    }
  });
  try { await enablePush(uid); }
  catch (error) { unsubscribe(); throw error; }
  return unsubscribe;
}

export async function testPush(uid) {
  const token = await enablePush(uid);
  return apiRequest('/api/push', { method: 'POST', authorized: true, data: { action: 'test', token } });
}
