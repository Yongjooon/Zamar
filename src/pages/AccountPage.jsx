import { useState } from 'react';
import { disablePush, enablePush, savedPushToken } from '../lib/push.js';
import Icon from '../components/Icon.jsx';

export default function AccountPage({ uid, profile, teamName, theme, onToggleTheme, onLogout, onToast }) {
  const [pushEnabled, setPushEnabled] = useState(() => Boolean(uid && savedPushToken(uid)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function togglePush() {
    if (!uid || busy) return;
    setBusy(true); setError('');
    try {
      if (pushEnabled) await disablePush(uid);
      else await enablePush(uid);
      setPushEnabled(!pushEnabled);
      window.dispatchEvent(new Event('zamar:push-changed'));
      onToast(pushEnabled ? '이 기기의 푸시 알림을 껐어요.' : '푸시 알림을 켰어요.');
    } catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }
  return <div className="accountPage formStack">
    <section className="card accountIdentity">
      <span className="identityAvatar">{profile.name.slice(-2)}</span>
      <div><div className="accountName">{profile.name}<span className="roleBadge">{profile.role === 'admin' ? '팀장' : '팀원'}</span></div>
        <p className="accountMeta">{profile.loginId} · {teamName}</p></div>
    </section>
    <h2 className="sectionLabel">사용 환경</h2>
    <section className="card settingsList">
      <button className="settingRow" type="button" role="switch" aria-checked={theme === 'dark'} onClick={onToggleTheme}>
        <Icon name="moon" /><span>다크 모드</span><span className={'settingToggle' + (theme === 'dark' ? ' on' : '')} /></button>
      <button className="settingRow" type="button" role="switch" aria-checked={pushEnabled} disabled={busy} onClick={togglePush}>
        <Icon name="bell" /><span>{busy ? '푸시 알림 연결 중…' : '휴대폰 푸시 알림'}</span><span className={'settingToggle' + (pushEnabled ? ' on' : '')} /></button>
      <a className="settingRow" href="#/password"><Icon name="lock" /><span>비밀번호 변경</span><Icon name="chevRight" /></a>
    </section>
    <p className="weekHint pushHint">iPhone은 Safari에서 홈 화면에 추가한 앱으로 열어 알림을 허용해 주세요. 앱 안의 알림함은 푸시 설정 없이도 사용할 수 있어요.</p>
    {error && <p className="formError" role="alert">{error}</p>}
    <h2 className="sectionLabel">나의 팀</h2>
    <section className="card settingsList">
      {profile.role === 'admin' && <a className="settingRow" href="#/admin"><Icon name="settings" /><span>멤버 관리</span><Icon name="chevRight" /></a>}
      <div className="settingRow"><Icon name="people" /><span>{teamName}</span><small className="weekHint">{profile.role === 'admin' ? '관리자' : '팀원'}</small></div>
    </section>
    <button className="ghostBtn logoutButton" type="button" onClick={onLogout}><Icon name="logout" />로그아웃</button>
    <p className="pageNote">zamar · 함께 준비하는 예배</p>
  </div>;
}
