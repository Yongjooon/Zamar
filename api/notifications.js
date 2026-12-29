import { requireActiveUser, route } from '../server/http.js';
import { listNotifications, updateNotifications } from '../server/notifications.js';

export default route(['GET', 'PATCH', 'DELETE'], async ({ auth, db }, request) => {
  const { uid } = await requireActiveUser({ auth, db }, request);
  if (request.method === 'GET') return listNotifications(db, uid, new Date(), request.query?.version);
  const action = request.method === 'DELETE'
    ? request.body?.all ? 'deleteAll' : 'delete'
    : request.body?.all ? 'readAll' : 'read';
  return updateNotifications(db, uid, { action, id: request.body?.id });
});
