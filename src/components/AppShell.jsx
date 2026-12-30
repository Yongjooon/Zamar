import Icon from './Icon.jsx';

const links = [
  { route: 'positions', href: '#/', title: '포지션', icon: 'positions' },
  { route: 'setlist', href: '#/setlist', title: '찬양 목록', icon: 'music' },
  { route: 'board', href: '#/board', title: '익명 게시판', icon: 'chat' },
];

export default function AppShell({ teamName, profile, route, pageTitle, onNavigate, onOpenNotifications, unreadCount = 0, contentHandlers, children }) {
  return <div className="app">
    <a className="skipLink" href="#main-content" onClick={(event) => {
      event.preventDefault(); document.getElementById('main-content')?.focus();
    }}>본문으로 이동</a>
    <aside className="desktopSidebar" aria-label="워크스페이스">
      <a className="brand" href="#/" aria-label={teamName + ' 홈'} onClick={onNavigate}>
        <span className="brandMark" aria-hidden="true">z.</span><span className="brandText">{teamName}</span>
      </a>
      <p className="sidebarCaption">WORKSPACE</p>
      <nav className="sideNav" aria-label="주 메뉴">
        {links.map((item) => <a key={item.route} className="sideLink" href={item.href} title={item.title}
          aria-current={route === item.route ? 'page' : undefined} onClick={onNavigate}>
          <Icon name={item.icon} /><span className="sideLinkLabel">{item.title}</span>
        </a>)}
      </nav>
      <div className="sidebarNote"><span>OUR NEXT WORSHIP</span><strong>함께 준비하는 주일</strong><p>각자의 자리에서,<br />하나의 마음으로.</p></div>
      <div className="sidebarBottom">
        {profile.role === 'admin' && <a className="sideLink" href="#/admin" title="팀 관리"
          aria-current={route === 'admin' ? 'page' : undefined} onClick={onNavigate}><Icon name="settings" /><span className="sideLinkLabel">팀 관리</span></a>}
        <a className="sideLink" href="#/account" title="내 계정"
          aria-current={route === 'account' || route === 'password' ? 'page' : undefined} onClick={onNavigate}><Icon name="user" /><span className="sideLinkLabel">내 계정</span></a>
        <a className="sidebarProfile" href="#/account" aria-label={profile.name + ' 내 계정'} onClick={onNavigate}>
          <span className="profileButton">{profile.name.slice(-2)}</span>
          <span className="sidebarProfileText"><strong>{profile.name}</strong><small>{profile.role === 'admin' ? '관리자' : '팀원'}</small></span>
        </a>
      </div>
    </aside>
    <header className="workspaceRail">
      <a className="brand" href="#/" aria-label={teamName + ' 홈'} onClick={onNavigate}>
        <span className="brandMark" aria-hidden="true">z.</span><span className="brandText">{teamName}</span>
      </a>
      <div className="workspaceBreadcrumb"><span>{teamName}</span><span aria-hidden="true">/</span><strong>{pageTitle}</strong></div>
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
