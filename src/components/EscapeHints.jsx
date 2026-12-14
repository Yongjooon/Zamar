import { useRef, useState } from 'react';
import { remainingEscapeHints } from '../data/escapeHints.js';
import Icon from './Icon.jsx';
import Modal from './Modal.jsx';

function HintImage({ hint }) {
  const [failed, setFailed] = useState(false);
  if (hint.src && !failed) {
    return <img className="escapeHintImage" src={hint.src} alt={hint.alt} draggable={false} onError={() => setFailed(true)} />;
  }
  return (
    <div className="escapeHintPlaceholder" role="status">
      <span aria-hidden="true">?</span>
      <p>{failed ? '힌트 이미지를 불러오지 못했어요.' : '힌트 이미지 준비 중'}</p>
    </div>
  );
}

export default function EscapeHints({ digits, onClose }) {
  const hints = remainingEscapeHints(digits);
  const [selectedId, setSelectedId] = useState(null);
  const swipeStart = useRef(null);
  const index = Math.max(0, hints.findIndex(({ clueId }) => clueId === selectedId));
  const hint = hints[index];
  const canMove = hints.length > 1;

  function move(direction) {
    if (canMove) setSelectedId(hints[(index + direction + hints.length) % hints.length].clueId);
  }

  return (
    <Modal title="힌트" className="escapeHints" onClose={onClose}>
      {hint ? (
        <section className="escapeHintCarousel" role="region" aria-roledescription="캐러셀" aria-label="남은 숫자의 힌트" tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
              event.preventDefault();
              move(event.key === 'ArrowLeft' ? -1 : 1);
            }
          }}>
          <p className="weekHint">아직 찾지 못한 숫자의 힌트입니다.</p>
          <div className="escapeHintViewport"
            onPointerDown={(event) => {
              if (!event.isPrimary || event.button !== 0) return;
              swipeStart.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerUp={(event) => {
              const start = swipeStart.current;
              if (!start || start.pointerId !== event.pointerId) return;
              swipeStart.current = null;
              const dx = event.clientX - start.x;
              const dy = event.clientY - start.y;
              if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.2) move(dx < 0 ? 1 : -1);
            }}
            onPointerCancel={() => { swipeStart.current = null; }}
            onLostPointerCapture={() => { swipeStart.current = null; }}>
            <HintImage key={hint.clueId + ':' + hint.src} hint={hint} />
          </div>
          <div className="escapeHintControls">
            <button className="iconBtn" type="button" aria-label="이전 힌트" disabled={!canMove} onClick={() => move(-1)}><Icon name="chevLeft" /></button>
            <p role="status" aria-live="polite" aria-atomic="true">{index + 1} / {hints.length}</p>
            <button className="iconBtn" type="button" aria-label="다음 힌트" disabled={!canMove} onClick={() => move(1)}><Icon name="chevRight" /></button>
          </div>
        </section>
      ) : <p className="weekHint" role="status">모든 숫자를 찾았습니다.</p>}
    </Modal>
  );
}
