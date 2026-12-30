import { useEffect, useState } from 'react';
import { signOut } from 'firebase/auth';
import './App.css';
import './Responsive.css';

import AppShell from './components/AppShell.jsx';
import NotificationsPanel from './components/NotificationsPanel.jsx';
import Icon from './components/Icon.jsx';
import Toast from './components/Toast.jsx';
import PositionsEditor from './components/PositionsEditor.jsx';
import WeekEditor from './components/WeekEditor.jsx';
import WeekToolbar from './components/WeekToolbar.jsx';
import WeekOverview from './components/WeekOverview.jsx';
import AdminPage from './pages/AdminPage.jsx';
import AccountPage from './pages/AccountPage.jsx';
import BoardPage from './pages/BoardPage.jsx';
import BoardWritePage from './pages/BoardWritePage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import PasswordPage from './pages/PasswordPage.jsx';
import PositionsPage from './pages/PositionsPage.jsx';
import SetlistPage from './pages/SetlistPage.jsx';

import { findCurrentWeekIndex } from './lib/date.js';
import { auth, firebaseReady } from './lib/firebase.js';
import { useSession } from './lib/session.js';
import { useTeam, useWeekEntries } from './lib/storage.js';
import { useHashRoute } from './lib/useHashRoute.js';
import { useTheme } from './lib/useTheme.js';
import { useNotifications } from './lib/useNotifications.js';
import { isSunday } from '../shared/team.js';
import { disablePush } from './lib/push.js';
import { NOTIFICATION_ID } from '../shared/notifications.js';
import { weekNeighbors } from './lib/weekNavigation.js';
import { useWeekSwipe } from './lib/useWeekSwipe.js';
import { useWeekSlide } from './lib/useWeekSlide.js';
import { useMembers } from './lib/useMembers.js';

const pages = {
  positions: { title: '포지션', description: '이번 주 예배 담당자를 확인하세요.' },
  setlist: { title: '찬양 목록', description: '예배 순서와 연습 영상을 확인하세요.' },
  board: { title: '익명 게시판', description: '이름 없이, 편안하게 이야기를 나눠요.' },
  boardWrite: { title: '익명 글 작성' },
  password: { title: '비밀번호 변경' },
  admin: { title: '팀 관리', description: '함께 섬기는 멤버를 관리해요.' },
  account: { title: '내 계정', description: '나의 정보와 사용 환경을 확인해요.' },
};

function StatusPage({ message, canLogout = false }) {
  return (
    <main className="loginShell">
      <section className="card loginCard formStack">
        <div className="brand"><span className="brandMark" aria-hidden="true">z.</span><strong>zamar</strong></div>
        <p role="status">{message}</p>
        {canLogout && <button className="ghostBtn" type="button" onClick={() => signOut(auth)}>로그아웃</button>}
      </section>
    </main>
  );
}

function AuthenticatedApp({ requestedRoute, theme, onToggleTheme }) {
  const { identity, account, loading } = useSession();
  if (loading) return <StatusPage message="로그인 상태를 확인하는 중…" />;
  if (!identity) return <LoginPage />;
  if (account?.profile?.status !== 'active') {
    return <StatusPage message={account?.error ?? '사용할 수 있는 계정이 없습니다. 관리자에게 문의해 주세요.'} canLogout />;
  }
  return <TeamApp key={identity.uid} uid={identity.uid} profile={account.profile} requestedRoute={requestedRoute}
    theme={theme} onToggleTheme={onToggleTheme} />;
}

function TeamApp({ uid, profile, requestedRoute, theme, onToggleTheme }) {
  const admin = profile.role === 'admin';
  const route = requestedRoute === 'admin' && !admin ? 'positions' : requestedRoute;
  const [now, setNow] = useState(() => new Date());
  const { team, weeks, error } = useTeam(now);
  const memberResult = useMembers();
  const [toast, setToast] = useState('');
  const [selectedSunday, setSelectedSunday] = useState(() => {
    const date = new URLSearchParams(window.location.hash.split('?')[1]).get('week');
    return isSunday(date) ? date : null;
  });
  const [editor, setEditor] = useState(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const feed = useNotifications(uid);
  const postId = new URLSearchParams(window.location.hash.split('?')[1]).get('post');
  const noticeId = new URLSearchParams(window.location.hash.split('?')[1]).get('notice');
  const markNotificationRead = feed.read;

  useEffect(() => {
    if (noticeId && NOTIFICATION_ID.test(noticeId)) void markNotificationRead(noticeId).catch(() => {});
  }, [noticeId, markNotificationRead]);

  useEffect(() => {
    function selectRequestedWeek() {
      const date = new URLSearchParams(window.location.hash.split('?')[1]).get('week');
      if (isSunday(date)) setSelectedSunday(date);
    }
    window.addEventListener('hashchange', selectRequestedWeek);
    return () => window.removeEventListener('hashchange', selectRequestedWeek);
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60000);
    return () => window.clearInterval(id);
  }, []);

  const selectedIndex = weeks?.findIndex(({ sunday }) => sunday === selectedSunday) ?? -1;
  const weekIndex = isSunday(selectedSunday) ? selectedIndex : findCurrentWeekIndex(weeks ?? [], team?.timezone, now);
  const week = weeks?.[weekIndex];
  const kind = route === 'setlist' ? 'songs' : 'positions';
  const result = useWeekEntries(['setlist', 'positions'].includes(route) ? week?.sunday : null, kind);
  const activeEditor = admin && editor?.route === route && (route === 'positions' || editor.sunday === week?.sunday);
  const { ref: weekSlideRef, transition: slideToWeek } = useWeekSlide(activeEditor ? null : route);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [route]);

  function selectWeek(index) {
    const next = weeks?.[index];
    if (!next || next.sunday === week?.sunday) return;
    void slideToWeek(next.sunday > (week?.sunday ?? selectedSunday) ? 1 : -1, () => {
      setSelectedSunday(next.sunday);
      setEditor(null);
    });
  }

  const swipeHandlers = useWeekSwipe((direction) => {
    const { previousIndex, nextIndex } = weekNeighbors(weeks ?? [], weekIndex, selectedSunday);
    selectWeek(direction < 0 ? previousIndex : nextIndex);
  });

  function openEditor() {
    setEditor({ route, sunday: week?.sunday });
    window.scrollTo({ top: 0 });
  }

  async function logout() {
    try { await disablePush(uid); }
    catch { /* Signing out must remain available while offline. */ }
    await signOut(auth).catch(() => setToast('로그아웃하지 못했어요. 다시 시도해 주세요.'));
  }

  function openNotification(item) {
    if (isSunday(item.sunday)) setSelectedSunday(item.sunday);
    setEditor(null);
    window.location.hash = item.href;
  }

  const weeklyPage = route === 'positions' || route === 'setlist';
  const needsTeam = weeklyPage;
  const { title, description } = pages[route];

  return (
    <AppShell teamName={team?.teamName ?? 'Zamar'} profile={profile} route={route === 'boardWrite' ? 'board' : route} pageTitle={title}
      contentHandlers={weeklyPage && !activeEditor ? swipeHandlers : undefined}
      unreadCount={feed.unreadCount} onOpenNotifications={() => setNotificationsOpen(true)} onNavigate={() => setEditor(null)}>
      <div className="pageHeading">
      <header className="pageHeader">
        <div>
        <h1>{activeEditor ? route === 'positions' ? '배정 편집' : title + ' 편집' : title}</h1>
        {description && !activeEditor && <p>{description}</p>}
        </div>
        {team && weeks && weeklyPage && !activeEditor && admin && (week || route === 'positions') && <button className="textBtn headingEdit" type="button" onClick={openEditor}>
          <Icon name="edit" />{route === 'positions' ? '배정 편집' : '곡 편집'}
        </button>}
      </header>
      {team && weeks && weeklyPage && !activeEditor && <WeekToolbar weeks={weeks} weekIndex={weekIndex} selectedSunday={selectedSunday} onSelectWeek={selectWeek} />}
      </div>
      {needsTeam && error && <p className="statusBanner formError" role="alert">{error}</p>}
      {needsTeam && (!team || !weeks) && !error && <p className="statusBanner weekHint" role="status">팀 정보를 불러오는 중…</p>}
      {needsTeam && weeks && isSunday(selectedSunday) && selectedIndex < 0 && <p className="statusBanner weekHint" role="status">
        {selectedSunday.replaceAll('-', '.')} 일자는 아직 등록되지 않았어요.{admin ? ' 배정 편집에서 일자를 추가할 수 있어요.' : ' 관리자에게 배정 등록을 요청해 주세요.'}
      </p>}

      {team && weeks && weeklyPage && !activeEditor && (
        <div className="weekViewport">
          <div className="weekSlide" ref={weekSlideRef}>
            {route === 'positions'
              ? <div className="positionsLayout"><div className="positionsMain"><PositionsPage week={week} result={result} profile={profile} uid={uid} members={memberResult.members} membersError={memberResult.error} /></div><WeekOverview week={week} /></div>
              : <SetlistPage key={week?.sunday} week={week} result={result} />}
          </div>
        </div>
      )}
      {activeEditor && route === 'positions' && <PositionsEditor weeks={weeks ?? []} initialSunday={isSunday(selectedSunday) ? selectedSunday : week?.sunday} timezone={team?.timezone}
        members={memberResult.members} membersError={memberResult.error}
        onSelectSunday={setSelectedSunday} onClose={() => setEditor(null)} onSaved={setToast} />}
      {activeEditor && route === 'setlist' && <WeekEditor key={week.sunday} sunday={week.sunday} kind="songs" onClose={() => setEditor(null)} onSaved={setToast} />}

      {route === 'board' && <BoardPage key={postId ?? 'feed'} postId={postId} now={now} onToast={setToast} />}
      {route === 'boardWrite' && <BoardWritePage onToast={setToast} />}
      {route === 'password' && <PasswordPage onToast={setToast} />}
      {route === 'admin' && <AdminPage onToast={setToast} />}
      {route === 'account' && <AccountPage uid={uid} profile={profile} teamName={team?.teamName ?? 'zamar'} theme={theme} onToggleTheme={onToggleTheme} onLogout={logout} onToast={setToast} />}
      {notificationsOpen && <NotificationsPanel feed={feed} onClose={() => setNotificationsOpen(false)} onNavigate={openNotification} />}
      <Toast message={toast} onClose={() => setToast('')} />
    </AppShell>
  );
}

export default function App() {
  const requestedRoute = useHashRoute();
  const { theme, toggleTheme } = useTheme();
  if (!firebaseReady) return <StatusPage message="Firebase 연결 설정이 필요합니다. 개발자 또는 관리자에게 문의해 주세요." />;
  return <AuthenticatedApp requestedRoute={requestedRoute} theme={theme} onToggleTheme={toggleTheme} />;
}
