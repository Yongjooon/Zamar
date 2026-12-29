import { isSunday, MAX_ENTRIES } from '../shared/team.js';
import { weekRetentionCutoff } from '../shared/retention.js';
import { HttpError } from './http.js';
import { bumpNotificationVersion, notificationRecord } from './notifications.js';
import { dispatchNotification } from './push.js';

export async function saveSongs(db, adminUid, { sunday, revision, entries } = {}) {
  if (!isSunday(sunday) || sunday < weekRetentionCutoff() || !Number.isSafeInteger(revision) || revision < 0
    || !Array.isArray(entries) || entries.length > MAX_ENTRIES) {
    throw new HttpError(400, '일자와 찬양 목록을 올바르게 입력해 주세요.');
  }
  const ids = new Set();
  const songs = entries.map((song, order) => {
    if (!song || typeof song.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(song.id)
      || ids.has(song.id) || typeof song.title !== 'string' || !song.title.trim() || song.title.trim().length > 120
      || typeof song.videoId !== 'string' || !/^[A-Za-z0-9_-]{11}$/.test(song.videoId)) {
      throw new HttpError(400, '곡 제목과 올바른 YouTube 영상 링크를 입력해 주세요.');
    }
    ids.add(song.id);
    return { id: song.id, title: song.title.trim(), videoId: song.videoId, order };
  });
  const weekRef = db.collection('weeks').doc(sunday);
  const eventId = await db.runTransaction(async (transaction) => {
    const admin = (await transaction.get(db.collection('users').doc(adminUid))).data();
    if (admin?.role !== 'admin' || admin.status !== 'active') throw new HttpError(403, '관리자 권한이 필요합니다.');
    const week = (await transaction.get(weekRef)).data();
    if (!week || week.songsRevision !== revision) throw new HttpError(409, '다른 변경사항이 저장되었습니다. 편집을 닫고 다시 열어 주세요.');
    const previous = await transaction.get(weekRef.collection('songs').orderBy('order'));
    const before = previous.docs.map((doc) => ({ id: doc.id, title: doc.data().title, videoId: doc.data().videoId, order: doc.data().order }));
    const changed = JSON.stringify(before) !== JSON.stringify(songs);
    previous.docs.filter((doc) => !ids.has(doc.id)).forEach((doc) => transaction.delete(doc.ref));
    songs.forEach(({ id, ...song }) => transaction.set(weekRef.collection('songs').doc(id), song));
    transaction.update(weekRef, { songsRevision: revision + 1 });
    if (!changed || songs.length === 0) return null;
    const id = 'songs-' + sunday + '-' + (revision + 1);
    transaction.create(db.collection('notificationEvents').doc(id), notificationRecord('songs', { sunday }));
    bumpNotificationVersion(transaction, db);
    return id;
  });
  if (eventId) await dispatchNotification(db, eventId);
  return { ok: true };
}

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
