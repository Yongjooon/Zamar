import { requireActiveUser, route } from '../server/http.js';
import { registerPush, unregisterPush } from '../server/push.js';

export default route(['POST', 'DELETE'], async (firebase, request) => {
  const { uid } = await requireActiveUser(firebase, request);
  return request.method === 'POST'
    ? registerPush(firebase.db, uid, request.body?.token)
    : unregisterPush(firebase.db, uid, request.body?.token);
});
