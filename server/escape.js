import { FieldValue } from 'firebase-admin/firestore';
import { ESCAPE_CLUES, escapeState, escapeView, isEscapeManager } from '../shared/escape.js';
import { HttpError } from './http.js';
import { ESCAPE_SCAN_COOLDOWN_MS, isEscapeTrap } from './escape-traps.js';

function progressResponse(record, serverNow = Date.now()) {
  return { progress: escapeView(record), serverNow };
}

export async function loadEscapeProgress(db, uid) {
  return progressResponse((await db.collection('escapeProgress').doc(uid).get()).data());
}

export async function listEscapeProgress(db, manager) {
  const [users, progress] = await Promise.all([
    db.collection('users').where('status', '==', 'active').select('loginId', 'name').get(),
    db.collection('escapeProgress').select('round', 'opened', 'acknowledged', 'scanBlockedUntil', 'penaltyCount').get(),
  ]);
  const saved = new Map(progress.docs.map((entry) => [entry.id, entry.data()]));
  const profiles = new Map(users.docs.map((entry) => [entry.id, entry.data()]));
  // Always include the authenticated manager, even if absent from the list query.
  if (manager && isEscapeManager(manager.profile)) profiles.set(manager.uid, manager.profile);
  const accounts = [...profiles].map(([uid, profile]) => ({
    uid,
    loginId: profile.loginId,
    name: profile.name,
    progress: escapeView(saved.get(uid)),
  })).sort((first, second) => {
    if (first.uid === manager?.uid) return -1;
    if (second.uid === manager?.uid) return 1;
    return first.loginId.localeCompare(second.loginId);
  });
  return { accounts, serverNow: Date.now() };
}

export async function resetEscapeProgress(db, uid, managerUid) {
  if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) {
    throw new HttpError(400, '초기화할 계정을 선택해 주세요.');
  }
  const ref = db.collection('escapeProgress').doc(uid);
  return db.runTransaction(async (transaction) => {
    const manager = (await transaction.get(db.collection('users').doc(managerUid))).data();
    if (!isEscapeManager(manager)) throw new HttpError(403, '게임 관리자만 사용할 수 있습니다.');
    const profile = (await transaction.get(db.collection('users').doc(uid))).data();
    if (!profile || profile.status !== 'active') throw new HttpError(404, '진행 중인 계정을 찾을 수 없습니다.');
    const current = escapeState((await transaction.get(ref)).data());
    const next = escapeState({ round: current.round + 1 });
    transaction.set(ref, { ...next, updatedAt: FieldValue.serverTimestamp() });
    return progressResponse(next);
  });
}

export async function updateEscapeProgress(db, uid, { action, code, round } = {}) {
  if (!['scan', 'acknowledge'].includes(action) || !Number.isSafeInteger(round) || round < 0) {
    throw new HttpError(400, '올바른 게임 진행 요청이 아닙니다.');
  }
  const clue = action === 'scan' && ESCAPE_CLUES.find(({ token }) => token === code);
  if (action === 'scan' && typeof code !== 'string') throw new HttpError(400, '자마르 방탈출 QR 코드가 아닙니다.');

  const ref = db.collection('escapeProgress').doc(uid);
  return db.runTransaction(async (transaction) => {
    const current = escapeState((await transaction.get(ref)).data());
    // Re-evaluate time on every transaction retry; never trust a client timestamp.
    const now = Date.now();
    if (current.round !== round) {
      throw new HttpError(409, '저장된 게임 진행 상태가 변경되었습니다. 다시 불러온 뒤 진행해 주세요.');
    }
    if (action === 'acknowledge') {
      if (current.opened.length !== ESCAPE_CLUES.length) throw new HttpError(409, '네 자리 숫자를 모두 찾은 뒤 확인할 수 있습니다.');
      if (current.acknowledged) return progressResponse(current, now);
      const next = { ...current, acknowledged: true };
      transaction.set(ref, { ...next, updatedAt: FieldValue.serverTimestamp() });
      return progressResponse(next, now);
    }
    // Check the account's cooldown before accepting ANY QR, including unknown codes.
    if (current.scanBlockedUntil > now) return { ...progressResponse(current, now), scanBlocked: true };
    if (isEscapeTrap(code)) {
      const next = { ...current, scanBlockedUntil: now + ESCAPE_SCAN_COOLDOWN_MS, penaltyCount: current.penaltyCount + 1 };
      transaction.set(ref, { ...next, updatedAt: FieldValue.serverTimestamp() });
      return { ...progressResponse(next, now), scanBlocked: true, penaltyApplied: true };
    }
    if (!clue) throw new HttpError(400, '자마르 방탈출 QR 코드가 아닙니다.');
    if (current.opened.includes(clue.id)) return { ...progressResponse(current, now), alreadyFound: true };
    const next = { ...current, opened: [...current.opened, clue.id] };
    transaction.set(ref, { ...next, updatedAt: FieldValue.serverTimestamp() });
    return { ...progressResponse(next, now), alreadyFound: false };
  });
}
