export const NOTIFICATION_LIMIT = 100;
export const NOTIFICATION_ID = /^[A-Za-z0-9_-]{1,160}$/;
export const DAY_MS = 86400000;

export function weeklyReminder(now = new Date()) {
  const local = new Date(now.getTime() + 9 * 3600000);
  const weekday = local.getUTCDay();
  local.setUTCDate(local.getUTCDate() - (weekday + 6) % 7);
  local.setUTCHours(0, 0, 0, 0);
  const monday = local.toISOString().slice(0, 10);
  const sunday = new Date(local.getTime() + 6 * DAY_MS).toISOString().slice(0, 10);
  return { id: 'weekly-' + monday, sunday, createdAt: local.getTime() - 9 * 3600000 };
}

export function notificationHref(notification) {
  if (notification.type === 'positions') return '#/?week=' + encodeURIComponent(notification.sunday);
  if (notification.type === 'songs') return '#/setlist?week=' + encodeURIComponent(notification.sunday);
  if (notification.postId) return '#/board?post=' + encodeURIComponent(notification.postId);
  return '#/board';
}
