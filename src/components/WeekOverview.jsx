import Icon from './Icon.jsx';
import { useMediaQuery } from '../lib/useMediaQuery.js';
import { useWeekEntries } from '../lib/storage.js';
import { splitSetlist } from '../../shared/setlist.js';

export default function WeekOverview({ week }) {
  const visible = useMediaQuery('(min-width: 720px)');
  const result = useWeekEntries(visible ? week?.sunday : null, 'songs');
  if (!visible) return null;

  const { songs, responseSong } = splitSetlist(result?.entries ?? []);
  const href = '#/setlist' + (week ? '?week=' + week.sunday : '');
  return <aside className="weekOverview" aria-label="이번 주 예배 준비">
    <section className="card overviewSongs">
      <div className="cardHead"><h2>이번 주 찬양</h2><a className="overviewAll" href={href}>전체 보기<Icon name="chevRight" /></a></div>
      {result?.error ? <p className="padded formError" role="alert">{result.error}</p>
        : week && !result ? <p className="padded weekHint" role="status">찬양 목록을 불러오는 중…</p>
          : songs.length || responseSong ? <>
            {songs.length > 0 && <ol className="overviewSongList">{songs.slice(0, 4).map((song, index) => <li key={song.id}>
              <a className="overviewSong" href={href}><span className="overviewSongNumber">{String(index + 1).padStart(2, '0')}</span>
                <span className="overviewSongCopy"><strong>{song.title}</strong><small>이번 주 찬양</small></span><Icon name="chevRight" /></a>
            </li>)}</ol>}
            {songs.length > 4 && <p className="overviewMore">외 {songs.length - 4}곡</p>}
            {responseSong && <a className="overviewResponse" href={href}><small>결단찬양</small><strong>{responseSong.title}</strong></a>}
          </> : <p className="padded weekHint">{week ? '등록된 찬양이 없습니다.' : '등록된 주차가 없습니다.'}</p>}
      <div className="overviewAction"><a className="primaryBtn" href={href}><Icon name="music" />찬양 목록 확인하기</a></div>
    </section>
    <section className="fellowshipCard"><Icon name="chat" /><h2>작은 나눔이 모여,<br />더 가까운 우리.</h2>
      <p>감사한 마음도, 기도가 필요한 순간도<br />익명으로 편안하게 나눠요.</p>
      <a href="#/board">익명 게시판 가기<Icon name="chevRight" /></a>
    </section>
  </aside>;
}
