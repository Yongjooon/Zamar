import { isEscapeManager } from '../shared/escape.js';
import { listEscapeProgress, resetEscapeProgress } from '../server/escape.js';
import { HttpError, requireActiveUser, route } from '../server/http.js';

export default route(['GET', 'POST'], async (firebase, request) => {
  const { uid, profile } = await requireActiveUser(firebase, request);
  if (!isEscapeManager(profile)) throw new HttpError(403, '게임 관리자만 사용할 수 있습니다.');
  if (request.method === 'GET') return listEscapeProgress(firebase.db, { uid, profile });
  if (request.body?.action !== 'reset') throw new HttpError(400, '올바른 게임 관리 요청이 아닙니다.');
  return resetEscapeProgress(firebase.db, request.body.uid, uid);
});
