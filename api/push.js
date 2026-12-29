import { requireActiveUser, route } from '../server/http.js';
import { registerPush, sendTestPush, unregisterPush } from '../server/push.js';

export default route(['POST', 'DELETE'], async (firebase, request) => {
  const { uid } = await requireActiveUser(firebase, request);
  if (request.method === 'POST' && request.body?.action === 'test') {
    return sendTestPush(firebase.db, uid, request.body?.token);
  }
  return request.method === 'POST'
    ? registerPush(firebase.db, uid, request.body?.token)
    : unregisterPush(firebase.db, uid, request.body?.token);
});
