import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountEmail, LOGIN_ID_PATTERN, normalizeLoginId } from '../shared/identity.js';
import { isSunday } from '../shared/team.js';
import { findCurrentWeekIndex, upcomingSunday } from '../src/lib/date.js';
import { postExpiration, weekRetentionCutoff } from '../shared/retention.js';
import { getVideoId } from '../src/lib/youtube.js';
import { swipeDirection, weekNeighbors } from '../src/lib/weekNavigation.js';

test('week swipes move left to the next week and right to the previous week, ignoring taps and vertical gestures', () => {
  const origin = { clientX: 150, clientY: 200 };
  assert.equal(swipeDirection(origin, { clientX: 60, clientY: 210 }), 1);
  assert.equal(swipeDirection(origin, { clientX: 240, clientY: 190 }), -1);
  assert.equal(swipeDirection(origin, { clientX: 175, clientY: 205 }), 0);
  assert.equal(swipeDirection(origin, { clientX: 160, clientY: 310 }), 0);
  assert.equal(swipeDirection(origin, { clientX: 230, clientY: 290 }), 0);
});

test('week navigation shares arrow boundaries and handles a requested date that is not registered', () => {
  const weeks = [{ sunday: '2026-12-27' }, { sunday: '2027-01-03' }, { sunday: '2027-01-17' }];
  assert.deepEqual(weekNeighbors(weeks, 1), { previousIndex: 0, nextIndex: 2 });
  assert.equal(weekNeighbors(weeks, 0).previousIndex, -1);
  assert.equal(weeks[weekNeighbors(weeks, 2).nextIndex], undefined);
  assert.deepEqual(weekNeighbors(weeks, -1, '2027-01-10'), { previousIndex: 1, nextIndex: 2 });
  assert.deepEqual(weekNeighbors([], -1, '2027-01-10'), { previousIndex: -1, nextIndex: -1 });
});

test('selects the upcoming Sunday using the team timezone', () => {
  assert.equal(upcomingSunday(new Date('2026-11-28T15:00:00Z')), '2026-11-29');
  assert.equal(upcomingSunday(new Date('2026-11-29T15:00:00Z')), '2026-12-06');
  const weeks = [{ sunday: '2026-11-22' }, { sunday: '2026-12-06' }];
  assert.equal(findCurrentWeekIndex(weeks, 'Asia/Seoul', new Date('2026-11-28T15:00:00Z')), 1);
  assert.equal(isSunday('2026-02-29'), false);
  assert.equal(isSunday('2026-11-29'), true);
});

test('maps login IDs to unique case-normalized Firebase identities', () => {
  const id = normalizeLoginId('  Zamar.Member  ');
  assert.equal(id, 'zamar.member');
  assert.equal(accountEmail(id), 'zamar.member@zamar.invalid');
  assert.match(id, LOGIN_ID_PATTERN);
  assert.doesNotMatch('zamar..member', LOGIN_ID_PATTERN);
  assert.doesNotMatch('zamar.', LOGIN_ID_PATTERN);
  assert.doesNotMatch('../admin', LOGIN_ID_PATTERN);
});

test('only accepts individual YouTube videos and trusted hosts', () => {
  const id = 'M7lc1UVf-VE';
  for (const url of [
    'https://www.youtube.com/watch?v=' + id,
    'https://youtu.be/' + id + '?si=123',
    'https://m.youtube.com/shorts/' + id,
    'https://www.youtube.com/live/' + id,
  ]) assert.equal(getVideoId(url), id);
  assert.equal(getVideoId('https://www.youtube.com.evil.test/watch?v=' + id), null);
  assert.equal(getVideoId('https://www.youtube.com/playlist?list=' + id), null);
  assert.equal(getVideoId('https://youtu.be/short'), null);
});


test('renders before the selected week or its entries have loaded', async () => {
  const [{ createElement }, { renderToStaticMarkup }, { createServer }] = await Promise.all([
    import('react'), import('react-dom/server'), import('vite'),
  ]);
  const server = await createServer({
    configFile: false,
    envFile: false,
    esbuild: { jsx: 'automatic' },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, watch: null, ws: false },
  });
  try {
    const { useWeekEntries } = await server.ssrLoadModule('/src/lib/storage.js');
    function WeekEntries({ sunday, kind }) {
      assert.equal(useWeekEntries(sunday, kind), null);
      return null;
    }
    assert.equal(renderToStaticMarkup(createElement(WeekEntries, { kind: 'positions' })), '');
    assert.equal(renderToStaticMarkup(createElement(WeekEntries, { sunday: '2026-11-29', kind: 'songs' })), '');

    // A team with no dates can still enter assignment management and add its first date.
    const { default: PositionsEditor } = await server.ssrLoadModule('/src/components/PositionsEditor.jsx');
    const manager = renderToStaticMarkup(createElement(PositionsEditor, {
      weeks: [], timezone: 'Asia/Seoul', onClose() {}, onSaved() {}, onSelectSunday() {},
    }));
    assert.match(manager, /일자별 배정 관리/);
    assert.match(manager, /일자 추가/);
    assert.match(manager, /aria-label="일자 삭제"/);
    assert.match(manager, /등록된 일자가 없습니다/);

    // Feed and composition use separate views; the feed always offers a route to writing.
    const { default: BoardPage } = await server.ssrLoadModule('/src/pages/BoardPage.jsx');
    const feed = renderToStaticMarkup(createElement(BoardPage, { now: new Date(), onToast() {} }));
    assert.match(feed, /최근 글/);
    assert.match(feed, /href="#\/board\/write"/);
    assert.match(feed, /작성하기/);
    assert.doesNotMatch(feed, /<textarea/);
    const { default: BoardWritePage } = await server.ssrLoadModule('/src/pages/BoardWritePage.jsx');
    const writer = renderToStaticMarkup(createElement(BoardWritePage, { onToast() {} }));
    assert.match(writer, /<textarea/);
    assert.match(writer, /maxLength="1000"/i);
    assert.match(writer, /목록으로/);
    assert.match(writer, /글 올리기/);

    const { default: PositionsPage } = await server.ssrLoadModule('/src/pages/PositionsPage.jsx');
    const roster = renderToStaticMarkup(createElement(PositionsPage, {
      week: { sunday: '2027-01-03' }, profile: { name: '검증 담당자' },
      result: { entries: [{ id: 'p1', role: '피아노', assignees: ['검증 담당자'] }, { id: 'p2', role: '싱어', assignees: [] }] },
    }));
    assert.match(roster, /검증 담당자 님의 포지션/);
    assert.match(roster, /함께 섬기는 사람들/);
    assert.match(roster, /미배정/);
    assert.match(roster, /\/church.png/);
    const automaticRoster = renderToStaticMarkup(createElement(PositionsPage, {
      week: { sunday: '2027-01-03' }, uid: 'one', profile: { name: '동명이인' },
      members: [{ uid: 'one', name: '동명이인' }, { uid: 'two', name: '동명이인' }],
      result: { entries: [{ id: 'piano', role: '피아노', assigneeIds: ['two'], assignees: ['동명이인'] }] },
    }));
    assert.match(automaticRoster, /aria-label="회중"/);
    assert.equal((automaticRoster.match(/class="myMark"/g) ?? []).length, 1);
    assert.match(automaticRoster, /2명/);
    const { default: WeekEditor } = await server.ssrLoadModule('/src/components/WeekEditor.jsx');
    const assignmentEditor = renderToStaticMarkup(createElement(WeekEditor, {
      sunday: '2027-01-03', kind: 'positions', embedded: true, members: [{ uid: 'one', name: '아직 배정 확인 전' }], onSaved() {},
    }));
    assert.equal((assignmentEditor.match(/포지션 초기화/g) ?? []).length, 1);
    assert.match(assignmentEditor, /포지션 추가/);
    assert.match(assignmentEditor, /자동 배정 회중/);
    assert.doesNotMatch(assignmentEditor, /아직 배정 확인 전/);
    assert.doesNotMatch(assignmentEditor, /담당자를 선택해 배정하세요/);
    const { default: AssigneePicker } = await server.ssrLoadModule('/src/components/AssigneePicker.jsx');
    const picker = renderToStaticMarkup(createElement(AssigneePicker, {
      role: '피아노', members: [{ uid: 'one', name: '담당자' }], selected: ['one'], unresolved: [], unavailable: new Map(), onChange() {},
    }));
    assert.match(picker, /변경/);
    assert.match(picker, /aria-haspopup="dialog"/);
    assert.doesNotMatch(picker, /<svg/);
    const { default: SetlistPage } = await server.ssrLoadModule('/src/pages/SetlistPage.jsx');
    const regularSong = { id: 'song1', title: '일반 테스트 곡', videoId: 'M7lc1UVf-VE' };
    const responseSong = { id: 'response', title: '결단 테스트 곡', videoId: 'M7lc1UVf-VE', section: 'response' };
    const playlist = renderToStaticMarkup(createElement(SetlistPage, {
      week: { sunday: '2027-01-03' }, result: { entries: [regularSong, responseSong] },
    }));
    assert.match(playlist, /이번 주 1곡/);
    assert.match(playlist, /결단 테스트 곡/);
    assert.ok(playlist.indexOf('aria-label="결단찬양"') > playlist.indexOf('이번 주 1곡'));
    const responseOnly = renderToStaticMarkup(createElement(SetlistPage, {
      week: { sunday: '2027-01-03' }, result: { entries: [responseSong] },
    }));
    assert.match(responseOnly, /<h2>결단 테스트 곡<\/h2>/);
    const emptyPlaylist = renderToStaticMarkup(createElement(SetlistPage, {
      week: { sunday: '2027-01-03' }, result: { entries: [] },
    }));
    assert.match(emptyPlaylist, /등록된 결단찬양이 없습니다/);
    const songEditor = renderToStaticMarkup(createElement(WeekEditor, {
      sunday: '2027-01-03', kind: 'songs', onClose() {}, onSaved() {},
    }));
    assert.match(songEditor, /결단찬양 추가/);
    const { default: NotificationsPanel } = await server.ssrLoadModule('/src/components/NotificationsPanel.jsx');
    const inbox = renderToStaticMarkup(createElement(NotificationsPanel, {
      feed: { notifications: [{ id: 'one', type: 'songs', title: '찬양 알림', body: '곡 확인', read: true, createdAt: Date.now() }], unreadCount: 0 },
      onClose() {}, onNavigate() {},
    }));
    assert.match(inbox, /isRead/);
    assert.match(inbox, /읽음/);
    assert.match(inbox, /알림 삭제/);
    const { default: WeekToolbar } = await server.ssrLoadModule('/src/components/WeekToolbar.jsx');
    const missingWeek = renderToStaticMarkup(createElement(WeekToolbar, {
      weeks: [{ sunday: '2026-12-27' }], weekIndex: -1, selectedSunday: '2027-01-03', onSelectWeek() {},
    }));
    assert.match(missingWeek, /2027년/);
    assert.doesNotMatch(missingWeek, /예배 주차|년 ·/);
    assert.match(missingWeek, /1월 3일/);
    assert.doesNotMatch(missingWeek, /12월 27일/);
  } finally {
    await server.close();
  }
});

test('keeps a rolling calendar year in Korea and clamps the leap-day boundary', () => {
  assert.equal(weekRetentionCutoff(new Date('2026-11-22T14:59:59Z')), '2025-11-22');
  assert.equal(weekRetentionCutoff(new Date('2026-11-22T15:00:00Z')), '2025-11-23');
  assert.equal(weekRetentionCutoff(new Date('2024-02-29T00:00:00Z')), '2023-02-28');
});

test('anonymous posts expire one calendar month later in Korea', () => {
  assert.equal(postExpiration(new Date('2026-01-31T10:15:00Z')).toISOString(), '2026-02-28T10:15:00.000Z');
  assert.equal(postExpiration(new Date('2026-12-20T10:15:00Z')).toISOString(), '2027-01-20T10:15:00.000Z');
  assert.equal(postExpiration(new Date('2026-01-31T15:00:00Z')).toISOString(), '2026-02-28T15:00:00.000Z');
});
