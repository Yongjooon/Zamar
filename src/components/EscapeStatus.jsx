import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../lib/session.js';
import Modal from './Modal.jsx';
import { useServerClock } from '../lib/useServerClock.js';
import { escapeScanRemainingSeconds, escapeScanWaitMessage } from '../../shared/escape.js';

export default function EscapeStatus({ onClose }) {
  const [accounts, setAccounts] = useState(null);
  const [busy, setBusy] = useState(true);
  const [resetUid, setResetUid] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [now, syncClock] = useServerClock();
  const working = useRef(false);

  const refresh = useCallback(async (signal) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await apiRequest('/api/escape-admin', { authorized: true, signal });
      if (!signal?.aborted) {
        setAccounts(result.accounts);
        syncClock(result.serverNow);
        setNotice('현재 진행 상황으로 갱신했습니다.');
      }
    } catch (error) {
      if (!signal?.aborted) setError(error.message);
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }, [syncClock]);

  useEffect(() => {
    const request = new AbortController();
    void refresh(request.signal);
    return () => request.abort();
  }, [refresh]);

  async function reset(account) {
    if (busy || working.current) return;
    working.current = true;
    setResetUid(account.uid);
    setError('');
    setNotice('');
    try {
      const result = await apiRequest('/api/escape-admin', {
        method: 'POST', authorized: true, data: { action: 'reset', uid: account.uid },
      });
      setAccounts((current) => current.map((entry) => entry.uid === account.uid ? { ...entry, progress: result.progress } : entry));
      syncClock(result.serverNow);
      setNotice(`${account.name} (${account.loginId})의 진행 상태를 초기화했습니다.`);
    } catch (error) {
      setError(error.message);
    } finally {
      working.current = false;
      setResetUid(null);
    }
  }

  return (
    <Modal title="방탈출 현황" className="escapeStatus" dismissible={!resetUid} onClose={onClose}>
      <div className="escapeStatusToolbar">
        <p className="weekHint">계정별로 발견한 숫자와 QR 인식 제한을 확인하세요.</p>
        <button className="ghostBtn" type="button" disabled={busy || Boolean(resetUid)} onClick={() => { if (!working.current) void refresh(); }}>{busy ? '불러오는 중…' : '새로고침'}</button>
      </div>
      {error && <p className="formError" role="alert">{error}</p>}
      {notice && <p className="weekHint" role="status">{notice}</p>}
      {!accounts && busy && <p className="weekHint" role="status">계정별 진행 상황을 불러오는 중…</p>}
      {accounts?.length === 0 && <p className="weekHint">표시할 계정이 없습니다.</p>}
      <div className="escapeStatusList" aria-busy={busy || Boolean(resetUid)}>
        {accounts?.map((account) => (
          <div className="escapeStatusRow" key={account.uid}>
            <div className="escapeStatusIdentity"><strong>{account.name}</strong><span className="weekHint">{account.loginId}{account.loginId === 'jooncode' ? ' · 게임 관리자' : ''}</span></div>
            <div className="escapeStatusProgress">
              <strong className="escapeStatusDigits" aria-label={'발견한 숫자: ' + account.progress.digits.join(' ')}>{account.progress.digits.join('')}</strong>
              <span className="weekHint">{account.progress.found} / 4{account.progress.complete ? ' · 클리어' : ''}</span>
              <span className="weekHint">인식 제한 {account.progress.penaltyCount}회</span>
              {escapeScanRemainingSeconds(account.progress, now) > 0 && <span className="weekHint">{escapeScanWaitMessage(escapeScanRemainingSeconds(account.progress, now))}</span>}
            </div>
            <button className="ghostBtn dangerText" type="button" aria-label={`${account.name} (${account.loginId}) 진행 초기화`} disabled={busy || Boolean(resetUid)} onClick={() => reset(account)}>{resetUid === account.uid ? '초기화 중…' : '초기화'}</button>
          </div>
        ))}
      </div>
    </Modal>
  );
}
