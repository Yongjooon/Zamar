import { isSunday, MAX_ASSIGNEES, MAX_ENTRIES } from '../shared/team.js';
import { isCongregation, isSinger } from '../shared/positions.js';
import { weekRetentionCutoff } from '../shared/retention.js';
import { HttpError } from './http.js';
import { bumpNotificationVersion, notificationRecord } from './notifications.js';
import { dispatchNotification } from './push.js';
import { isResponseSong } from '../shared/setlist.js';

export async function savePositions(db, adminUid, { sunday, revision, entries } = {}) {
  if (!isSunday(sunday) || sunday < weekRetentionCutoff() || !Number.isSafeInteger(revision) || revision < 0
    || !Array.isArray(entries) || entries.length > MAX_ENTRIES) {
    throw new HttpError(400, '일자와 포지션을 올바르게 입력해 주세요.');
  }
  const ids = new Set();
  const roles = new Set();
  const assigned = new Set();
  const positions = entries.map((entry, order) => {
    if (!entry || typeof entry.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(entry.id) || ids.has(entry.id)
      || typeof entry.role !== 'string' || !entry.role.trim() || entry.role.trim().length > 60 || roles.has(entry.role.trim())
      || isCongregation(entry.role) || !Array.isArray(entry.assigneeIds) || entry.assigneeIds.length > MAX_ASSIGNEES
      || (!isSinger(entry.role) && entry.assigneeIds.length > 1)) {
      throw new HttpError(400, '포지션 이름을 확인해 주세요. 싱어 외 포지션은 한 명만 선택할 수 있습니다.');
    }
    for (const uid of entry.assigneeIds) {
      if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid) || assigned.has(uid)) {
        throw new HttpError(400, '한 회원은 한 포지션에만 배정할 수 있습니다.');
      }
      assigned.add(uid);
    }
    ids.add(entry.id); roles.add(entry.role.trim());
    return { id: entry.id, role: entry.role.trim(), assigneeIds: entry.assigneeIds, order };
  });
  const ref = db.collection('weeks').doc(sunday);
  return db.runTransaction(async (transaction) => {
    const admin = (await transaction.get(db.collection('users').doc(adminUid))).data();
    if (admin?.role !== 'admin' || admin.status !== 'active') throw new HttpError(403, '관리자 권한이 필요합니다.');
    const week = (await transaction.get(ref)).data();
    if (!week || week.positionsRevision !== revision) throw new HttpError(409, '배정이 변경되었습니다. 편집을 닫고 다시 열어 주세요.');
    const previous = await transaction.get(ref.collection('positions'));
    const profiles = await Promise.all([...assigned].map(async (uid) => [uid, (await transaction.get(db.collection('users').doc(uid))).data()]));
    if (profiles.some(([, profile]) => profile?.status !== 'active' || typeof profile.name !== 'string')) {
      throw new HttpError(409, '선택한 회원이 탈퇴했거나 사용할 수 없는 계정입니다. 회원 목록을 다시 확인해 주세요.');
    }
    const names = new Map(profiles.map(([uid, profile]) => [uid, profile.name]));
    previous.docs.filter((doc) => !ids.has(doc.id)).forEach((doc) => transaction.delete(doc.ref));
    positions.forEach(({ id, ...position }) => transaction.set(ref.collection('positions').doc(id), {
      ...position, assignees: position.assigneeIds.map((uid) => names.get(uid)),
    }));
    transaction.update(ref, { positionsRevision: revision + 1, positionCount: positions.length });
    return { ok: true };
  });
}

export async function saveSongs(db, adminUid, { sunday, revision, entries } = {}) {
  if (!isSunday(sunday) || sunday < weekRetentionCutoff() || !Number.isSafeInteger(revision) || revision < 0
    || !Array.isArray(entries) || entries.length > MAX_ENTRIES + 1) {
    throw new HttpError(400, '일자와 찬양 목록을 올바르게 입력해 주세요.');
  }
  const ids = new Set();
  const validated = entries.map((song) => {
    if (!song || typeof song.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(song.id)
      || ids.has(song.id) || typeof song.title !== 'string' || !song.title.trim() || song.title.trim().length > 120
      || typeof song.videoId !== 'string' || !/^[A-Za-z0-9_-]{11}$/.test(song.videoId)
      || (song.section !== undefined && song.section !== 'response')) {
      throw new HttpError(400, '곡 제목과 올바른 YouTube 영상 링크를 입력해 주세요.');
    }
    ids.add(song.id);
    return { id: song.id, title: song.title.trim(), videoId: song.videoId, ...(isResponseSong(song) ? { section: 'response' } : {}) };
  });
  const regular = validated.filter((song) => !isResponseSong(song));
  const response = validated.filter(isResponseSong);
  if (regular.length > MAX_ENTRIES || response.length > 1) throw new HttpError(400, '찬양은 최대 30곡, 결단찬양은 한 곡만 등록할 수 있습니다.');
  const songs = [...regular, ...response].map((song, order) => ({ ...song, order }));
  const weekRef = db.collection('weeks').doc(sunday);
  const eventId = await db.runTransaction(async (transaction) => {
    const admin = (await transaction.get(db.collection('users').doc(adminUid))).data();
    if (admin?.role !== 'admin' || admin.status !== 'active') throw new HttpError(403, '관리자 권한이 필요합니다.');
    const week = (await transaction.get(weekRef)).data();
    if (!week || week.songsRevision !== revision) throw new HttpError(409, '다른 변경사항이 저장되었습니다. 편집을 닫고 다시 열어 주세요.');
    const previous = await transaction.get(weekRef.collection('songs').orderBy('order'));
    const before = previous.docs.map((doc) => ({ id: doc.id, title: doc.data().title, videoId: doc.data().videoId,
      ...(isResponseSong(doc.data()) ? { section: 'response' } : {}), order: doc.data().order }));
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
