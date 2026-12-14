import { useState } from 'react';
import { isEscapeManager } from '../../shared/escape.js';
import EscapeStatus from '../components/EscapeStatus.jsx';

export default function EscapePage({ profile }) {
  const [statusOpen, setStatusOpen] = useState(false);
  return (
    <main className="escapePage" aria-labelledby="escape-title">
      <a className="escapeBack" href="#/">← Zamar로 돌아가기</a>
      <div className="escapeMessage">
        <h1 id="escape-title">자마르 방탈출</h1>
        <a className="escapeStart" href="#/escape/play" lang="en">start<span aria-hidden="true"> →</span></a>
        {isEscapeManager(profile) && <button className="escapeStatusButton" type="button" onClick={() => setStatusOpen(true)}>현황</button>}
      </div>
      {isEscapeManager(profile) && statusOpen && <EscapeStatus onClose={() => setStatusOpen(false)} />}
    </main>
  );
}
