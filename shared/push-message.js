export function pushMessage(payload = {}) {
  const data = payload.data ?? {};
  return {
    title: data.title || payload.notification?.title || 'zamar',
    options: {
      body: data.body || payload.notification?.body || '',
      icon: '/zamar-192.png',
      tag: data.notificationId || payload.messageId,
      data: { href: typeof data.href === 'string' && data.href.startsWith('#/') ? data.href : '#/' },
    },
  };
}

export function showPushMessage(registration, payload) {
  if (!registration) throw new Error('푸시 알림 연결을 찾지 못했어요. 알림을 껐다가 다시 켜 주세요.');
  const { title, options } = pushMessage(payload);
  return registration.showNotification(title, options);
}
