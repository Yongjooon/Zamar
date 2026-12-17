import { useCallback, useEffect, useRef, useState } from 'react';
import Icon from '../components/Icon.jsx';
import Modal from '../components/Modal.jsx';
import QrCamera from '../components/QrCamera.jsx';
import EscapeHints from '../components/EscapeHints.jsx';
import { apiRequest } from '../lib/session.js';
import { useServerClock } from '../lib/useServerClock.js';
import { escapeScanRemainingSeconds, escapeScanWaitMessage } from '../../shared/escape.js';

const scenes = [
  { src: '/escape-gift-1.png', alt: '리본이 묶인 선물 상자', label: '선물 상자를 열어보세요' },
  { src: '/escape-gift-1.png', alt: '1단계: 리본이 묶인 선물 상자', label: '리본이 묶인 선물 상자' },
  { src: '/escape-gift-2.png', alt: '2단계: 리본이 풀린 선물 상자', label: '리본이 풀렸어요' },
  { src: '/escape-gift-3.png', alt: '3단계: 뚜껑이 열린 선물 상자', label: '상자 뚜껑이 열렸어요' },
  { src: '/escape-gift-4.png', alt: '4단계: 열린 선물 상자에서 환한 빛이 나오는 모습', label: '클리어' },
];

export default function EscapePlayPage() {
  const [cameraOpen, setCameraOpen] = useState(false);
  const [hintRound, setHintRound] = useState(null);
  const [progress, setProgress] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [rewardNoticeRound, setRewardNoticeRound] = useState(null);
  const [now, syncClock] = useServerClock();
  const working = useRef(false);
  const requestVersion = useRef(0);

  const refresh = useCallback(async (signal) => {
    const version = ++requestVersion.current;
    const result = await apiRequest('/api/escape', { authorized: true, signal });
    if (version === requestVersion.current) {
      setProgress(result.progress);
      syncClock(result.serverNow);
    }
  }, [syncClock]);

  useEffect(() => {
    const request = new AbortController();
    function reload() {
      if (working.current || document.hidden) return;
      refresh(request.signal).catch((error) => {
        if (!request.signal.aborted) setError(error.message);
      });
    }
    reload();
    window.addEventListener('focus', reload);
    document.addEventListener('visibilitychange', reload);
    return () => {
      request.abort();
      window.removeEventListener('focus', reload);
      document.removeEventListener('visibilitychange', reload);
    };
  }, [refresh]);

  const round = progress?.round;
  const rewardNotice = round !== undefined && rewardNoticeRound === round;
  const save = useCallback(async (action, code) => {
    if (working.current || round === undefined) return;
    working.current = true;
    requestVersion.current++;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await apiRequest('/api/escape', {
        authorized: true, method: 'POST', data: { action, code, round },
      });
      setProgress(result.progress);
      syncClock(result.serverNow);
      setNotice(result.scanBlocked
        ? result.penaltyApplied ? '함정 QR을 발견했습니다.' : ''
        : action === 'acknowledge' ? '돌아가서 선물을 얻으세요' : result.alreadyFound ? '이미 찾은 QR 코드입니다. 다른 QR 코드를 찾아보세요.' : '새로운 숫자를 찾았습니다!');
    } catch (error) {
      // Reload after ambiguous failures or changes in another tab/device.
      try { await refresh(); } catch { /* Keep the last confirmed state. */ }
      setError(error.message);
    } finally {
      working.current = false;
      setBusy(false);
    }
  }, [round, refresh, syncClock]);

  const onResult = useCallback((value) => {
    setCameraOpen(false);
    void save('scan', value);
  }, [save]);

  const digits = progress?.digits ?? ['?', '?', '?', '?'];
  const scene = scenes[progress?.found ?? 0];
  const scanRemainingSeconds = escapeScanRemainingSeconds(progress, now);

  return (
    <main className="escapePage escapePlayPage" aria-label="자마르 방탈출 게임">
      <a className="escapeBack" href="#/escape">← 처음으로</a>
      <div className="escapeGame">
        <button className="escapeHintButton" type="button" disabled={!progress || busy || progress.complete} onClick={() => setHintRound(round)}>힌트</button>
        <div className="escapeCode" role="group" aria-label={'발견한 숫자: ' + digits.join(' ')}>
          {digits.map((digit, index) => <span key={index} className={digit !== '?' ? 'isRevealed' : undefined} aria-hidden="true">{digit}</span>)}
        </div>
        <div className={'escapeScene' + (progress?.complete ? ' isComplete' : '')}>
          <img className="escapePath" src={scene.src} width="1536" height="1024" alt={scene.alt} />
          {progress?.complete && <strong className="escapeClear">클리어</strong>}
        </div>
        <p className="escapeProgress" role="status">{busy ? '계정에 저장하는 중…' : progress ? `${progress.found} / 4 · ${scene.label}` : '저장된 진행 상태를 불러오는 중…'}</p>
        {!progress?.complete && <button className="escapeCapture" type="button" disabled={!progress || busy || scanRemainingSeconds > 0} onClick={() => { setError(''); setNotice(''); setCameraOpen(true); }}>
          <Icon name="camera" />촬영하기
        </button>}
        {notice && <p className="escapeNotice" role="status">{notice}</p>}
        {scanRemainingSeconds > 0 && <p className="escapeNotice" role="status">{escapeScanWaitMessage(scanRemainingSeconds)}</p>}
        {error && !progress?.complete && <p className="formError" role="alert">{error}</p>}
        {!progress && error && <button className="ghostBtn" type="button" onClick={() => {
          setError('');
          refresh().catch((error) => setError(error.message));
        }}>다시 불러오기</button>}
      </div>
      {progress && !progress.complete && hintRound === round && <EscapeHints digits={digits} onClose={() => setHintRound(null)} />}
      {cameraOpen && !progress?.complete && scanRemainingSeconds === 0 && <QrCamera onClose={() => setCameraOpen(false)} onResult={onResult} />}
      {progress?.complete && !progress.acknowledged && (
        <Modal title={rewardNotice ? '선물을 받으세요!' : '축하합니다!'} className="escapeComplete" dismissible={false} showCloseButton={false}>
          <div className="escapeCompleteMessage">
            <Icon name="check" />
            {rewardNotice ? <p>돌아가서 선물을 얻으세요</p> : <>
              <p>네 자리 숫자를 모두 찾고<br />선물 상자를 열었습니다!</p>
              <strong>{digits.join('')}</strong>
            </>}
          </div>
          {error && <p className="formError" role="alert">{error}</p>}
          <button className="primaryBtn" type="button" disabled={busy} onClick={() => {
            if (rewardNotice) void save('acknowledge');
            else setRewardNoticeRound(round);
          }}>{busy ? '저장 중…' : '확인'}</button>
        </Modal>
      )}
    </main>
  );
}
