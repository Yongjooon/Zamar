import { requireActiveUser, route } from '../server/http.js';
import { listMembers } from '../server/accounts.js';

export default route(['GET'], async (firebase, request) => {
  const { profile } = await requireActiveUser(firebase, request);
  return listMembers(firebase.db, profile.role === 'admin');
});
