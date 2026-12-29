import { useState } from 'react';
import Icon from './Icon.jsx';
import Modal from './Modal.jsx';

const formatTime = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const icons = { positions: 'positions', songs: 'music', post: 'chat', comment: 'chat' };

export default function NotificationsPanel({ feed, onClose, onNavigate }) {
  const [clearing, setClearing] = useState(false);
  async function open(item) {
    try { if (!item.read) await feed.read(item.id); onNavigate(item); onClose(); } catch { /* The panel displays the request error. */ }
  }
  return (
    <Modal title="알림" className="notificationsDialog" onClose={onClose} dismissible={!feed.busy}>
      <p className="weekHint">다가오는 예배를 함께 준비해요.</p>
      <div className="actionRow notificationTools">
        <button className="ghostBtn" type="button" disabled={feed.busy || !feed.unreadCount} onClick={() => { void feed.readAll().catch(() => {}); }}>모두 읽음</button>
        <button className="ghostBtn dangerText" type="button" disabled={feed.busy || !feed.notifications.length} onClick={() => setClearing(true)}>모두 삭제</button>
      </div>
      {feed.error && <p className="formError" role="alert">{feed.error}</p>}
      {!feed.notifications.length && !feed.error && <div className="empty"><Icon name="bell" />새로운 알림이 없어요.</div>}
      <div className="notificationList">
        {feed.notifications.map((item) => <div className={'notificationItem' + (item.read ? ' isRead' : '')} key={item.id}>
          <button className="notificationOpen" type="button" disabled={feed.busy} onClick={() => { void open(item); }}>
            <span className="notificationIcon"><Icon name={icons[item.type] ?? 'bell'} /></span>
            <span className="notificationCopy"><strong>{item.title}</strong><span>{item.body}</span>
              <small>{formatTime.format(new Date(item.createdAt))} · {item.read ? '읽음' : '안 읽음'}</small></span>
            {!item.read && <span className="unreadDot" aria-hidden="true" />}
          </button>
          <button className="iconBtn notificationDelete" type="button" aria-label={item.title + ' 알림 삭제'} disabled={feed.busy}
            onClick={() => { void feed.remove(item.id).catch(() => {}); }}><Icon name="trash" /></button>
        </div>)}
      </div>
      {clearing && <Modal title="알림을 모두 삭제할까요?" dismissible={!feed.busy} onClose={() => setClearing(false)}>
        <p className="weekHint">현재 알림함의 알림만 삭제됩니다. 게시글과 배정 정보는 유지돼요.</p>
        <div className="actionRow dialogActions">
          <button className="ghostBtn" type="button" disabled={feed.busy} onClick={() => setClearing(false)}>취소</button>
          <button className="dangerBtn" type="button" disabled={feed.busy} onClick={async () => { try { await feed.removeAll(); setClearing(false); } catch { setClearing(false); } }}>모두 삭제</button>
        </div>
      </Modal>}
    </Modal>
  );
}
