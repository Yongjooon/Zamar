import { useRef, useState } from 'react';
import { apiRequest } from '../lib/session.js';
import Icon from '../components/Icon.jsx';

export default function BoardWritePage({ onToast }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const working = useRef(false);

  async function postMessage(event) {
    event.preventDefault();
    const text = new FormData(event.currentTarget).get('text').trim();
    if (!text || working.current) return;
    working.current = true;
    setBusy(true);
    setError('');
    try {
      await apiRequest('/api/board', { authorized: true, method: 'POST', data: { type: 'post', text } });
      onToast('익명 글을 올렸습니다.');
      window.location.hash = '#/board';
    } catch (error) {
      setError(error.message);
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="card boardComposer">
      <div className="padded formStack">
        <p className="retentionNotice"><Icon name="clock" /><span>글과 댓글은 익명으로 표시되며, 게시글 작성 한 달 뒤 글과 댓글이 함께 자동 삭제됩니다.</span></p>
        <form className="formStack" onSubmit={postMessage}>
          <label>익명 글<textarea className="input boardInput" name="text" rows={8} maxLength={1000}
            placeholder="팀에 나누고 싶은 이야기를 적어 주세요." disabled={busy} required /></label>
          {error && <p className="formError" role="alert">{error}</p>}
          <div className="actionRow boardComposerActions">
            <button className="ghostBtn" type="button" disabled={busy} onClick={() => { window.location.hash = '#/board'; }}>목록으로</button>
            <button className="primaryBtn" type="submit" disabled={busy}><Icon name="edit" />{busy ? '등록 중…' : '글 올리기'}</button>
          </div>
        </form>
      </div>
    </section>
  );
}
