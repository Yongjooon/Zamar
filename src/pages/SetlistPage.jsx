import Icon from '../components/Icon.jsx';
import SetlistPlayer from '../components/SetlistPlayer.jsx';
import { splitSetlist } from '../../shared/setlist.js';

export default function SetlistPage({ week, result }) {
  const { songs, responseSong } = splitSetlist(result?.entries ?? []);
  const playlist = [...songs, ...(responseSong ? [responseSong] : [])];
  const playlistKey = playlist.map(({ videoId }) => videoId).join(',');

  if (playlist.length > 0) return <SetlistPlayer key={playlistKey} playlistKey={playlistKey} songs={playlist} />;

  return (
    <div className="setlistGrid">
      <section className="card">
        <div className="cardHead"><h2>찬양 목록</h2></div>
        <div className={result?.error ? 'empty formError' : 'empty'} role={result?.error ? 'alert' : 'status'}>
          <span className="emptyIcon"><Icon name="music" /></span>
          {result?.error ?? (week && !result ? '곡 목록을 불러오는 중…' : '등록된 곡이 없습니다.')}
        </div>
      </section>
      <section aria-label="결단찬양">
        <div className="songOverview"><strong>결단찬양</strong></div>
        <p className="card padded weekHint">{result?.error ? '곡 정보를 확인하지 못했습니다.' : week && !result ? '결단찬양을 불러오는 중…' : '등록된 결단찬양이 없습니다.'}</p>
      </section>
    </div>
  );
}
