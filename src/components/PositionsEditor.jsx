import { useState } from 'react';
import { formatSundayLabel, upcomingSunday } from '../lib/date.js';
import { apiRequest } from '../lib/session.js';
import { createWeek } from '../lib/storage.js';
import Icon from './Icon.jsx';
import Modal from './Modal.jsx';
import WeekEditor from './WeekEditor.jsx';
import { isSunday } from '../../shared/team.js';

export default function PositionsEditor({ weeks, initialSunday, timezone, onSelectSunday, onClose, onSaved, members = null, membersError = '' }) {
  const [sunday, setSunday] = useState(initialSunday ?? '');
  const [adding, setAdding] = useState(false);
  const [savingDate, setSavingDate] = useState(false);
  const [savingEntries, setSavingEntries] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [editorVersion, setEditorVersion] = useState(0);
  const [pendingAction, setPendingAction] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [error, setError] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const busy = savingDate || savingEntries;
  const week = weeks.find((entry) => entry.sunday === sunday);

  function execute(action) {
    setPendingAction(null);
    setDirty(false);
    setError('');
    setAdding(action.type === 'add');
    setEditorVersion((version) => version + 1);
    if (action.type === 'select') {
      setSunday(action.sunday);
      onSelectSunday(action.sunday);
    }
    if (action.type === 'close') onClose();
  }

  function requestAction(action) {
    if (busy) return;
    if (dirty) setPendingAction(action);
    else execute(action);
  }

  async function addDate(event) {
    event.preventDefault();
    if (busy) return;
    const date = new FormData(event.currentTarget).get('sunday');
    setSavingDate(true);
    setError('');
    try {
      await createWeek(date);
      setSunday(date);
      onSelectSunday(date);
      setAdding(false);
      onSaved('새 일자를 추가했습니다.');
    } catch (error) {
      setError(error.message);
    } finally {
      setSavingDate(false);
    }
  }

  async function removeDate() {
    if (!pendingDelete || busy) return;
    setSavingDate(true);
    setDeleteError('');
    try {
      await apiRequest('/api/weeks', {
        method: 'DELETE', authorized: true,
        data: {
          sunday: pendingDelete.sunday,
          positionsRevision: pendingDelete.positionsRevision,
          songsRevision: pendingDelete.songsRevision,
        },
      });
      const next = weeks.find((entry) => entry.sunday > pendingDelete.sunday)
        ?? weeks.findLast((entry) => entry.sunday < pendingDelete.sunday);
      setSunday(next?.sunday ?? '');
      onSelectSunday(next?.sunday ?? null);
      setDirty(false);
      setPendingDelete(null);
      setEditorVersion((version) => version + 1);
      onSaved('일자를 삭제했습니다.');
    } catch (error) {
      setDeleteError(error.message);
    } finally {
      setSavingDate(false);
    }
  }

  return (
    <section className="card positionsEditor">
      <div className="cardHead">
        <h2>일자별 배정 관리</h2>
        <button className="ghostBtn" type="button" disabled={busy} onClick={() => requestAction({ type: 'close' })}>닫기</button>
      </div>
      <div className="padded formStack">
        <div className="positionsDateToolbar">
          <label className="formStack">편집할 일자
            <select className="input" value={week?.sunday ?? ''} disabled={busy || weeks.length === 0}
              onChange={(event) => requestAction({ type: 'select', sunday: event.target.value })}>
              <option value="" disabled>일자를 선택해 주세요</option>
              {weeks.map((entry) => <option key={entry.sunday} value={entry.sunday}>{formatSundayLabel(entry.sunday)}</option>)}
            </select>
          </label>
          <div className="actionRow">
            <button className="ghostBtn dateIconButton" type="button" aria-label="일자 추가" title="일자 추가" disabled={busy || adding} onClick={() => requestAction({ type: 'add' })}>
              <Icon name="plus" />
            </button>
            <button className="ghostBtn dangerText dateIconButton" type="button" aria-label="일자 삭제" title="일자 삭제" disabled={busy || !week || adding} onClick={() => {
              setDeleteError('');
              setPendingDelete(week);
            }}><Icon name="trash" /></button>
          </div>
        </div>
        {adding && (
          <form className="formStack dateCreateForm" onSubmit={addDate}>
            <label>새 일자 (일요일)<input className="input" type="date" name="sunday" defaultValue={!week && isSunday(sunday) ? sunday : upcomingSunday(new Date(), timezone)} disabled={busy} required /></label>
            <div className="actionRow">
              <button className="primaryBtn" type="submit" disabled={busy}>{savingDate ? '추가 중…' : '추가하기'}</button>
              <button className="ghostBtn" type="button" disabled={busy} onClick={() => { setAdding(false); setError(''); }}>취소</button>
            </div>
          </form>
        )}
        {error && <p className="formError" role="alert">{error}</p>}
        {week && !adding && <WeekEditor key={sunday + ':' + editorVersion} sunday={sunday} kind="positions" embedded
          members={members} membersError={membersError} onSaved={onSaved} onBusyChange={setSavingEntries} onDirtyChange={setDirty} />}
        {!week && !adding && <p className="weekHint" role="status">
          {weeks.length === 0 ? '등록된 일자가 없습니다. 일자를 추가해 배정을 시작하세요.' : '편집할 일자를 선택해 주세요.'}
        </p>}
      </div>
      {pendingAction && <Modal title="저장하지 않은 변경이 있습니다" onClose={() => setPendingAction(null)}>
        <p className="weekHint">변경사항을 저장하지 않고 계속할까요?</p>
        <div className="actionRow dialogActions">
          <button className="ghostBtn" type="button" onClick={() => setPendingAction(null)}>계속 편집</button>
          <button className="dangerBtn" type="button" onClick={() => execute(pendingAction)}>저장하지 않고 계속</button>
        </div>
      </Modal>}
      {pendingDelete && <Modal title="이 일자를 삭제할까요?" dismissible={!savingDate} onClose={() => setPendingDelete(null)}>
        <strong>{formatSundayLabel(pendingDelete.sunday)}</strong>
        <p className="weekHint">이 일자의 포지션 배정과 Setlist가 함께 삭제되며 복구할 수 없습니다.</p>
        {deleteError && <p className="formError" role="alert">{deleteError}</p>}
        <div className="actionRow dialogActions">
          <button className="ghostBtn" type="button" disabled={savingDate} onClick={() => setPendingDelete(null)}>취소</button>
          <button className="dangerBtn" type="button" disabled={savingDate} onClick={removeDate}>{savingDate ? '삭제 중…' : '일자 삭제'}</button>
        </div>
      </Modal>}
    </section>
  );
}
