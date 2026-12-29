import { useEffect, useRef, useState } from 'react';
import { loadYouTubePlayer, youtubeUrl } from '../lib/youtube.js';
import Icon from './Icon.jsx';
import { splitSetlist } from '../../shared/setlist.js';

function SongButton({ song, index, number = index + 1, selected, onPlay, label }) {
  return <button className="songButton" type="button" aria-current={index === selected ? 'true' : undefined} onClick={() => onPlay(index)}>
    <span className="songNumber">{String(number).padStart(2, '0')}</span>
    <span className="songCopy"><span className="songTitle">{song.title}</span><small>{label}</small></span>
    <span className="songIcon"><Icon name={index === selected ? 'music' : 'chevRight'} /></span>
  </button>;
}

export default function SetlistPlayer({ songs, playlistKey }) {
  const { songs: regularSongs, responseSong } = splitSetlist(songs);
  const host = useRef(null);
  const player = useRef(null);
  const selectedIndex = useRef(0);
  const [selected, setSelected] = useState(0);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    let instance;
    const wrapper = host.current;
    const videoIds = playlistKey.split(',');
    loadYouTubePlayer().then((yt) => {
      if (!active) return;
      const frame = document.createElement('div');
      wrapper.append(frame);
      instance = new yt.Player(frame, {
        videoId: videoIds[0],
        playerVars: { playsinline: 1, origin: window.location.origin },
        events: {
          onReady(event) {
            if (!active) return;
            player.current = event.target;
            event.target.getIframe().title = 'Setlist YouTube 플레이어';
            event.target.cuePlaylist(videoIds, selectedIndex.current);
            setReady(true);
          },
          onStateChange(event) {
            if (!active || event.data !== yt.PlayerState.PLAYING) return;
            const index = event.target.getPlaylistIndex();
            if (index >= 0 && index < videoIds.length) setSelected(index);
            setMessage('');
          },
          onAutoplayBlocked() {
            if (active) setMessage('플레이어의 재생 버튼을 눌러 주세요.');
          },
          onError(event) {
            if (!active) return;
            const index = event.target.getPlaylistIndex();
            if (index >= 0 && index < videoIds.length) setSelected(index);
            setMessage('이 영상은 앱에서 재생할 수 없습니다. YouTube에서 열어 주세요.');
          },
        },
      });
    }).catch((error) => {
      if (active) setMessage(error.message);
    });

    return () => {
      active = false;
      player.current = null;
      instance?.destroy();
      wrapper.replaceChildren();
    };
  }, [playlistKey]);

  function play(index) {
    if (index < 0 || index >= songs.length) return;
    selectedIndex.current = index;
    setSelected(index);
    if (ready && player.current) {
      setMessage('');
      player.current.playVideoAt(index);
    }
  }

  return (
    <div className="setlistGrid">
      <section className="playlistSection" aria-label="찬양 목록">
        <div className="songOverview"><strong>이번 주 {regularSongs.length}곡</strong><span>예배 순서대로 확인해 보세요</span></div>
        {regularSongs.length ? <ol className="card songList">
          {regularSongs.map((song, index) => <li key={song.id}>
            <SongButton song={song} index={index} selected={selected} onPlay={play} label="이번 주 찬양" />
          </li>)}
        </ol> : <p className="card padded weekHint">등록된 찬양이 없습니다.</p>}
      </section>
      <section className="responseSection" aria-label="결단찬양">
        <div className="songOverview"><strong>결단찬양</strong>{responseSong && <span>1곡</span>}</div>
        {responseSong ? <div className="card songList">
          <SongButton song={responseSong} index={regularSongs.length} number={1} selected={selected} onPlay={play} label="결단찬양" />
        </div> : <p className="card padded weekHint">등록된 결단찬양이 없습니다.</p>}
      </section>
      <section className="card playerCard" aria-label="YouTube 재생">
        <div className="videoFrame">
          <div className="videoPlaceholder"><Icon name="play" /></div>
          <div className="videoHost" ref={host} />
        </div>
        <div className="padded formStack">
          <h2>{songs[selected].title}</h2>
          {!ready && !message && <p className="weekHint" role="status">플레이어를 불러오는 중…</p>}
          {message && <p className="formError" role="status">{message}</p>}
          <div className="actionRow playerActions">
            <button className="iconBtn" aria-label="이전 곡" type="button" onClick={() => play(selected - 1)} disabled={selected === 0}><Icon name="chevLeft" /></button>
            <button className="iconBtn" aria-label="다음 곡" type="button" onClick={() => play(selected + 1)} disabled={selected === songs.length - 1}><Icon name="chevRight" /></button>
            <a className="textBtn" href={youtubeUrl(songs[selected].videoId)} target="_blank" rel="noreferrer">YouTube에서 열기<Icon name="external" /></a>
          </div>
        </div>
      </section>
    </div>
  );
}
