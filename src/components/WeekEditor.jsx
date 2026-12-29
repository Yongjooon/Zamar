import { useEffect, useState } from 'react';
import { MAX_ASSIGNEES, MAX_ENTRIES } from '../../shared/team.js';
import { loadEditorEntries, saveWeekEntries } from '../lib/storage.js';
import { getVideoId, youtubeUrl } from '../lib/youtube.js';
import { isCongregation, isSinger, positionRoster, resolveAssignees } from '../../shared/positions.js';
import AssigneePicker from './AssigneePicker.jsx';
import { isResponseSong, splitSetlist } from '../../shared/setlist.js';

export default function WeekEditor({ sunday, kind, onClose, onSaved, embedded = false, onBusyChange, onDirtyChange, members = null, membersError = '' }) {
  const [source, setSource] = useState(null);
  const [rows, setRows] = useState([]);
  const [responseSong, setResponseSong] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const positions = kind === 'positions';

  useEffect(() => {
    let active = true;
    loadEditorEntries(sunday, kind).then((data) => {
      if (!active) return;
      setSource(data);
      setRows(data.entries.filter((row) => kind === 'positions' ? !isCongregation(row.role) : !isResponseSong(row)).map((row) => kind === 'positions'
        ? { ...row }
        : { id: row.id, title: row.title, url: youtubeUrl(row.videoId) }));
      if (kind === 'songs') {
        const response = splitSetlist(data.entries).responseSong;
        setResponseSong(response ? { id: response.id, title: response.title, url: youtubeUrl(response.videoId), section: 'response' } : null);
      }
    }).catch((error) => {
      if (active) setError(error.message);
    });
    return () => { active = false; };
  }, [sunday, kind]);

  function change(id, field, value) {
    setRows((current) => current.map((row) => row.id === id ? { ...row, [field]: value } : row));
    setNotice('');
    onDirtyChange?.(true);
  }

  function add() {
    if (rows.length === MAX_ENTRIES) return;
    const id = crypto.randomUUID();
    const row = positions ? { id, role: '', assigneeIds: [], assignees: [] } : { id, title: '', url: '' };
    setRows((current) => [...current, row]);
    onDirtyChange?.(true);
  }

  function selectAssignees(id, assigneeIds) {
    setRows((current) => current.map((row) => row.id === id ? { ...row, assigneeIds, assignees: [] } : row));
    setNotice('');
    onDirtyChange?.(true);
  }

  function changeResponse(field, value) {
    setResponseSong((current) => ({ ...current, [field]: value }));
    onDirtyChange?.(true);
  }

  function addResponse() {
    if (!source || busy || responseSong) return;
    setResponseSong({ id: crypto.randomUUID(), title: '', url: '', section: 'response' });
    onDirtyChange?.(true);
  }

  function resetPositions() {
    setRows((current) => current.map((row) => ({ ...row, assigneeIds: [], assignees: [] })));
    setError('');
    setNotice('담당자 배정을 모두 비웠어요. 저장하면 해당 날짜에 적용됩니다.');
    onDirtyChange?.(true);
  }

  function move(index, amount) {
    const next = [...rows];
    [next[index], next[index + amount]] = [next[index + amount], next[index]];
    setRows(next);
  }

  async function submit(event) {
    event.preventDefault();
    if (!source || busy || (positions && (!members || membersError))) return;
    setError('');
    setBusy(true);
    onBusyChange?.(true);
    try {
      const entries = [...rows, ...(!positions && responseSong ? [responseSong] : [])].map((row) => {
        if (positions) {
          const role = row.role.trim();
          const { ids, unresolved } = resolveAssignees(row, members);
          if (!role || role.length > 60 || isCongregation(role)) throw new Error('포지션 이름을 확인해 주세요. 회중은 자동으로 정해집니다.');
          if (unresolved.length) throw new Error(role + '의 기존 담당자를 등록 회원에서 다시 선택해 주세요.');
          if (ids.length > MAX_ASSIGNEES || (!isSinger(role) && ids.length > 1)) {
            throw new Error('싱어만 여러 명을 선택할 수 있습니다. 다른 포지션은 한 명을 선택해 주세요.');
          }
          return { id: row.id, role, assigneeIds: ids };
        }
        const title = row.title.trim();
        const videoId = getVideoId(row.url);
        if (!title || !videoId) throw new Error('모든 곡의 제목과 올바른 YouTube 영상 링크를 입력해 주세요.');
        return { id: row.id, title, videoId, ...(isResponseSong(row) ? { section: 'response' } : {}) };
      });
      if (positions && new Set(entries.map(({ role }) => role)).size !== entries.length) {
        throw new Error('같은 이름의 포지션이 있습니다.');
      }
      if (positions) {
        const ids = entries.flatMap((row) => row.assigneeIds);
        if (new Set(ids).size !== ids.length) throw new Error('같은 회원을 여러 포지션에 배정할 수 없습니다. 중복 배정을 해제해 주세요.');
      }
      await saveWeekEntries(sunday, kind, source.revision, entries);
      setSource({ revision: source.revision + 1, entries });
      if (positions) setRows(entries.map((row) => ({ ...row, assignees: row.assigneeIds.map((uid) => members.find((member) => member.uid === uid).name) })));
      onDirtyChange?.(false);
      setNotice('');
      onSaved(positions ? '포지션을 저장했습니다.' : 'Setlist를 저장했습니다.');
      if (!embedded) onClose();
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  const saveDisabled = busy || !source || (positions && (!members || Boolean(membersError)));
  const assignedRows = positions ? rows.map((row) => ({ ...row, ...resolveAssignees(row, members ?? []) })) : [];
  const congregation = positions && members && source ? positionRoster(rows, members).at(-1) : null;

  return (
    <section className={embedded ? 'positionEntriesEditor' : 'card editorCard'}>
      {!embedded && <div className="cardHead">
        <h2>{sunday}</h2>
        <button type="button" className="ghostBtn" onClick={onClose} disabled={busy}>닫기</button>
      </div>}
      <form className={embedded ? 'formStack' : 'formStack padded'} onSubmit={submit}>
        {positions && <div className="actionRow positionEditorActions">
          <button className="ghostBtn" type="button" onClick={add} disabled={busy || !source || rows.length === MAX_ENTRIES}>포지션 추가</button>
          <button className="ghostBtn dangerText" type="button" onClick={resetPositions} disabled={busy || !source}>포지션 초기화</button>
          <button className="primaryBtn" type="submit" disabled={saveDisabled}>{busy ? '저장 중…' : '저장'}</button>
        </div>}
        {positions && membersError && <p className="formError" role="alert">{membersError}</p>}
        {notice && <p className="weekHint" role="status">{notice}</p>}
        {!source && !error && <p className="weekHint" role="status">편집할 목록을 불러오는 중…</p>}
        <div className="editorGrid">{rows.map((row, index) => (
          <fieldset key={row.id} className="formStack editorRow" disabled={busy}>
            <legend>{positions ? '포지션' : '곡'} {index + 1}</legend>
            {positions ? (
              <>
                <label>포지션 이름<input className="input" value={row.role} maxLength={60} required onChange={(event) => change(row.id, 'role', event.target.value)} /></label>
                {isCongregation(row.role) ? <p className="weekHint">회중은 아래에 자동으로 표시됩니다. 다른 포지션 이름을 입력해 주세요.</p> : <AssigneePicker role={row.role} members={members} selected={assignedRows[index].ids} unresolved={assignedRows[index].unresolved}
                  unavailable={new Map(assignedRows.filter((other) => other.id !== row.id).flatMap((other) => other.ids.map((uid) => [uid, other.role || '다른 포지션'])))}
                  disabled={busy || !source || Boolean(membersError)} onChange={(ids) => selectAssignees(row.id, ids)} />}
              </>
            ) : (
              <>
                <label>곡 제목<input className="input" value={row.title} maxLength={120} required onChange={(event) => change(row.id, 'title', event.target.value)} /></label>
                <label>YouTube 링크<input className="input" type="url" value={row.url} maxLength={1000} autoCapitalize="none" required onChange={(event) => change(row.id, 'url', event.target.value)} /></label>
              </>
            )}
            {!positions && <div className="actionRow">
              <button className="ghostBtn" type="button" onClick={() => move(index, -1)} disabled={index === 0}>위로</button>
              <button className="ghostBtn" type="button" onClick={() => move(index, 1)} disabled={index === rows.length - 1}>아래로</button>
              <button className="ghostBtn" type="button" onClick={() => setRows((current) => current.filter(({ id }) => id !== row.id))}>빼기</button>
            </div>}
          </fieldset>
        ))}</div>
        {!positions && <section className="responseEditor formStack" aria-labelledby="response-editor-heading">
          <div className="sectionHead"><h3 id="response-editor-heading">결단찬양</h3>
            {!responseSong && <button className="ghostBtn" type="button" onClick={addResponse} disabled={busy || !source}>결단찬양 추가</button>}
          </div>
          {responseSong ? <fieldset className="formStack editorRow" disabled={busy}>
            <legend>결단찬양</legend>
            <label>곡 제목<input className="input" value={responseSong.title} maxLength={120} required onChange={(event) => changeResponse('title', event.target.value)} /></label>
            <label>YouTube 링크<input className="input" type="url" value={responseSong.url} maxLength={1000} autoCapitalize="none" required onChange={(event) => changeResponse('url', event.target.value)} /></label>
            <div className="actionRow"><button className="ghostBtn" type="button" onClick={() => { setResponseSong(null); onDirtyChange?.(true); }}>빼기</button></div>
          </fieldset> : <p className="weekHint">{!source ? '결단찬양을 불러오는 중…' : '등록된 결단찬양이 없습니다.'}</p>}
        </section>}
        {positions && <section className="congregationPreview" aria-label="자동 배정 회중">
          <strong>회중 <small>자동 배정{congregation ? ` · ${congregation.assignees.length}명` : ''}</small></strong>
          <p>{membersError ? '회원 목록을 확인하지 못했습니다.' : congregation ? congregation.assignees.join(', ') || '모든 회원이 포지션에 배정되어 있어요.'
            : members ? '배정 정보를 불러오는 중…' : '회원 목록을 불러오는 중…'}</p>
        </section>}
        {error && <p className="formError" role="alert">{error}</p>}
        {source && (
          <div className={'actionRow' + (positions ? ' positionEditorFooter' : '')}>
            <button className="ghostBtn" type="button" onClick={add} disabled={busy || rows.length === MAX_ENTRIES}>{positions ? '포지션 추가' : '곡 추가'}</button>
            <button className="primaryBtn" type="submit" disabled={saveDisabled}>{busy ? '저장 중…' : '저장'}</button>
          </div>
        )}
      </form>
    </section>
  );
}
