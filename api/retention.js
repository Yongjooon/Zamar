import { HttpError, route } from '../server/http.js';
import { pruneExpired } from '../server/retention.js';
import { ensureWeeklyReminder, pruneNotifications } from '../server/notifications.js';
import { dispatchPendingNotifications } from '../server/push.js';

export default route(['GET'], async ({ db }, request) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.authorization !== 'Bearer ' + secret) {
    throw new HttpError(401, 'Unauthorized');
  }
  await ensureWeeklyReminder(db);
  await dispatchPendingNotifications(db);
  await pruneNotifications(db);
  const removed = await pruneExpired(db, new Date(), 10000);
  console.info('Expired Zamar data removed', removed);
  return { removed };
});
