import { useEffect, useState } from 'react';
import { collection, doc, getDocFromServer, getDocsFromServer, onSnapshot, orderBy, query, runTransaction, where } from 'firebase/firestore';
import { weekRetentionCutoff } from '../../shared/retention.js';
import { isSunday, MAX_ENTRIES, POSITION_ROLES } from '../../shared/team.js';
import { db } from './firebase.js';
import { apiRequest } from './session.js';

export function useTeam(now) {
  const cutoff = weekRetentionCutoff(now);
  const [team, setTeam] = useState(null);
  const [weeks, setWeeks] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const stopTeam = onSnapshot(doc(db, 'config', 'team'), (snapshot) => {
      if (snapshot.exists()) setTeam(snapshot.data());
      else setError('팀 정보가 없습니다. 초기 데이터 이관을 확인해 주세요.');
    }, () => setError('팀 정보를 불러오지 못했습니다.'));
    const stopWeeks = onSnapshot(query(collection(db, 'weeks'), where('sunday', '>=', cutoff), orderBy('sunday')), (snapshot) => {
      setWeeks(snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() })));
    }, () => setError('주차 목록을 불러오지 못했습니다.'));
    return () => {
      stopTeam();
      stopWeeks();
    };
  }, [cutoff]);

  return { team, weeks: weeks?.filter(({ sunday }) => sunday >= cutoff) ?? null, error };
}

export function useWeekEntries(sunday, kind) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!sunday) return;
    const items = query(collection(db, 'weeks', sunday, kind), orderBy('order'));
    return onSnapshot(items, (snapshot) => {
      setResult({ sunday, kind, entries: snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() })) });
    }, () => setResult({ sunday, kind, error: '목록을 불러오지 못했습니다.' }));
  }, [kind, sunday]);

  return result && result.sunday === sunday && result.kind === kind ? result : null;
}

function assertRetained(sunday) {
  if (!isSunday(sunday)) throw new Error('일요일 날짜를 선택해 주세요.');
  if (sunday < weekRetentionCutoff()) throw new Error('오늘 기준 1년보다 오래된 주차입니다.');
}

export async function createWeek(sunday) {
  assertRetained(sunday);
  const weekRef = doc(db, 'weeks', sunday);
  await runTransaction(db, async (transaction) => {
    if ((await transaction.get(weekRef)).exists()) throw new Error('이미 등록된 주차입니다.');
    transaction.set(weekRef, {
      sunday, positionCount: POSITION_ROLES.length, positionsRevision: 0, songsRevision: 0,
    });
    POSITION_ROLES.forEach((role, order) => {
      transaction.set(doc(weekRef, 'positions', 'p' + (order + 1)), { role, assignees: [], order });
    });
  });
}

export async function loadEditorEntries(sunday, kind) {
  assertRetained(sunday);
  const weekRef = doc(db, 'weeks', sunday);
  const versionField = kind === 'positions' ? 'positionsRevision' : 'songsRevision';
  const before = (await getDocFromServer(weekRef)).data();
  if (!before) throw new Error('주차를 찾을 수 없습니다.');
  const snapshot = await getDocsFromServer(query(collection(weekRef, kind), orderBy('order')));
  const after = (await getDocFromServer(weekRef)).data();
  if (before[versionField] !== after?.[versionField]) {
    throw new Error('목록이 변경되었습니다. 편집을 닫고 다시 열어 주세요.');
  }
  return { revision: before[versionField], entries: snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() })) };
}

export async function saveWeekEntries(sunday, kind, revision, entries) {
  assertRetained(sunday);
  if (entries.length > MAX_ENTRIES + (kind === 'songs' ? 1 : 0)) throw new Error('포지션·찬양은 최대 30개, 결단찬양은 별도로 한 곡까지 등록할 수 있습니다.');
  return apiRequest('/api/weeks', {
    method: 'POST', authorized: true, data: { kind, sunday, revision, entries },
  });
}
