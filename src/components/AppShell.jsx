import Icon from './Icon.jsx';

const links = [
  { route: 'positions', href: '#/', title: '포지션', icon: 'positions' },
  { route: 'setlist', href: '#/setlist', title: '찬양 목록', icon: 'music' },
  { route: 'board', href: '#/board', title: '익명 게시판', icon: 'chat' },
];

export default function AppShell({ teamName, profile, route, onNavigate, onOpenNotifications, unreadCount = 0, contentHandlers, children }) {
  return <div className="app">
    <a className="skipLink" href="#main-content" onClick={(event) => {
      event.preventDefault(); document.getElementById('main-content')?.focus();
    }}>본문으로 이동</a>
    <header className="workspaceRail">
      <a className="brand" href="#/" aria-label={teamName + ' 홈'} onClick={onNavigate}>
        <span className="brandMark" aria-hidden="true">z.</span><span className="brandText">{teamName}</span>
      </a>
      <div className="topActions">
        <button className="iconBtn notificationBell" type="button" aria-label={'알림' + (unreadCount ? ` · 안 읽은 알림 ${unreadCount}개` : '')} onClick={onOpenNotifications}>
          <Icon name="bell" />{unreadCount > 0 && <span className="noticeDot" aria-hidden="true" />}
        </button>
        <a className="profileButton" href="#/account" aria-label="내 계정" onClick={onNavigate}>{profile.name.slice(-2)}</a>
      </div>
    </header>
    <main id="main-content" className={'content content--' + route + (contentHandlers ? ' weekSwipeArea' : '')} tabIndex={-1} {...contentHandlers}>{children}</main>
    <nav className="mobileNav" aria-label="주 메뉴">
      {links.map((item) => <a key={item.route} className="navLink" href={item.href} aria-current={route === item.route ? 'page' : undefined} onClick={onNavigate}>
        <Icon name={item.icon} /><span>{item.title}</span>
      </a>)}
    </nav>
  </div>;
}
