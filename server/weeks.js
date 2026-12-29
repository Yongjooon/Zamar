import { isSunday } from '../shared/team.js';
import { HttpError } from './http.js';

export async function deleteWeek(db, adminUid, { sunday, positionsRevision, songsRevision } = {}) {
  if (!isSunday(sunday) || !Number.isSafeInteger(positionsRevision) || positionsRevision < 0
    || !Number.isSafeInteger(songsRevision) || songsRevision < 0) {
    throw new HttpError(400, '삭제할 일자를 올바르게 선택해 주세요.');
  }
  const ref = db.collection('weeks').doc(sunday);
  return db.runTransaction(async (transaction) => {
    const admin = (await transaction.get(db.collection('users').doc(adminUid))).data();
    if (admin?.role !== 'admin' || admin.status !== 'active') {
      throw new HttpError(403, '관리자 권한이 필요합니다.');
    }
    const week = (await transaction.get(ref)).data();
    if (!week) throw new HttpError(404, '이미 삭제되었거나 존재하지 않는 일자입니다.');
    if (week.positionsRevision !== positionsRevision || week.songsRevision !== songsRevision) {
      throw new HttpError(409, '배정 또는 Setlist가 변경되었습니다. 취소한 뒤 일자를 다시 확인해 주세요.');
    }
    const children = await Promise.all(['positions', 'songs'].map((name) => transaction.get(ref.collection(name))));
    for (const group of children) {
      for (const entry of group.docs) transaction.delete(entry.ref);
    }
    transaction.delete(ref);
    return { deleted: true };
  });
}
