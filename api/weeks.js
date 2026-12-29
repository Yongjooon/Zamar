import { requireAdmin, route } from '../server/http.js';
import { deleteWeek, saveSongs } from '../server/weeks.js';

export default route(['POST', 'DELETE'], async (firebase, request) => {
  const adminUid = await requireAdmin(firebase, request);
  if (request.method === 'POST') return saveSongs(firebase.db, adminUid, request.body);
  return deleteWeek(firebase.db, adminUid, request.body);
});
