import { requireAdmin, route } from '../server/http.js';
import { deleteWeek } from '../server/weeks.js';

export default route(['DELETE'], async (firebase, request) => {
  const adminUid = await requireAdmin(firebase, request);
  return deleteWeek(firebase.db, adminUid, request.body);
});
