import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { Timestamp } from 'firebase-admin/firestore';
import { test } from 'node:test';
import { deleteApp, initializeApp } from 'firebase/app';
import {
  connectAuthEmulator, EmailAuthProvider, getAuth, reauthenticateWithCredential,
  signInWithEmailAndPassword, updatePassword,
} from 'firebase/auth';
import {
  connectFirestoreEmulator, doc, getDocFromServer, getDocsFromServer, collection,
  getFirestore, setDoc, terminate, updateDoc, writeBatch,
} from 'firebase/firestore';
import accounts from '../api/accounts.js';
import members from '../api/members.js';
import board from '../api/board.js';
import retention from '../api/retention.js';
import weeks from '../api/weeks.js';
import notifications from '../api/notifications.js';
import push from '../api/push.js';
import { notificationActorKey, notificationRecord, ensureWeeklyReminder } from '../server/notifications.js';
import { dispatchNotification, sendTestPush } from '../server/push.js';
import { provisionAccount } from '../server/accounts.js';
import { getFirebaseAdmin } from '../server/firebase-admin.js';
import { accountEmail } from '../shared/identity.js';
import { weekRetentionCutoff } from '../shared/retention.js';
import { upcomingSunday } from '../src/lib/date.js';

const projectId = 'demo-zamar';
const initialPassword = 'demo-invitation';
const adminPassword = initialPassword;
const adminId = 'zamaradmin';
const emulatorAddress = /^(localhost|127\.0\.0\.1):\d{1,5}$/;
if (!emulatorAddress.test(process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '') ||
    !emulatorAddress.test(process.env.FIRESTORE_EMULATOR_HOST ?? '')) {
  throw new Error('Run this test with local Firebase Auth and Firestore emulators.');
}
process.env.FIREBASE_PROJECT_ID = projectId;
process.env.ZAMAR_INITIAL_PASSWORD = initialPassword;
process.env.CRON_SECRET = 'demo-only-retention-secret';

function sdk(name) {
  const app = initializeApp({ projectId, apiKey: 'demo-api-key' }, name);
  const auth = getAuth(app);
  const db = getFirestore(app);
  connectAuthEmulator(auth, 'http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST, { disableWarnings: true });
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  connectFirestoreEmulator(db, host, Number(port));
  return { app, auth, db };
}

async function request(handler, method, body, token, query = {}) {
  const headers = { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) };
  let status;
  const response = { setHeader() {}, status(code) { status = code; return response; }, json(result) { return { status, result }; } };
  return handler({ method, body, headers, query }, response);
}

const seed = () => execFileSync(process.execPath, ['scripts/seed-data.js', '--apply'], { encoding: 'utf8' });

test('Firebase application accounts, Firestore rules, and repeatable seed', async () => {
  const endpoints = [
    'http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST + '/emulator/v1/projects/' + projectId + '/accounts',
    'http://' + process.env.FIRESTORE_EMULATOR_HOST + '/emulator/v1/projects/' + projectId + '/databases/(default)/documents',
  ];
  for (const endpoint of endpoints) {
    const response = await fetch(endpoint, { method: 'DELETE' });
    assert.equal(response.ok, true, 'Reset failed for the local demo project');
  }
  const seedWeeks = JSON.parse(readFileSync('src/data/Data.json', 'utf8')).weeks;
  const retainedSeed = seedWeeks.filter(({ sunday }) => sunday >= weekRetentionCutoff());
  assert.match(seed(), new RegExp('Imported ' + retainedSeed.length + ' weeks; skipped 0'));
  assert.match(seed(), new RegExp('Imported 0 weeks; skipped ' + retainedSeed.length));
  const models = getFirebaseAdmin();
  // Only the emulator fixture bootstraps the first admin; account creation always makes members.
  const { account: initialAdmin } = await provisionAccount(models, {
    loginId: adminId, name: '팀장', password: adminPassword, role: 'admin',
  });
  assert.equal(initialAdmin.role, 'user');
  await models.db.doc('users/' + initialAdmin.uid).update({ role: 'admin' });

  const admin = sdk('admin');
  const member = sdk('member');
  const changedPassword = 'member-changed-password';
  const loginId = 'choir.member';
  const future = Date.now() + 2 * 365 * 24 * 60 * 60 * 1000;
  const weekDate = retainedSeed[0]?.sunday ?? upcomingSunday(new Date(future));
  const newSunday = upcomingSunday(new Date(future + 7 * 24 * 60 * 60 * 1000));
  if (retainedSeed.length === 0) {
    const week = models.db.doc('weeks/' + weekDate);
    await week.set({ sunday: weekDate, positionCount: 11, positionsRevision: 0, songsRevision: 0 });
    for (const i of Array.from({length:11}, (_, index) => index)) {
      await week.collection('positions').doc('p' + i).set({ role: 'Role ' + i, assignees: [], order: i });
    }
  }

  try {
    const docFor = (client, ...path) => doc(client.db, ...path);
    await assert.rejects(getDocFromServer(docFor(member, 'weeks', weekDate)), { code: 'permission-denied' });
    const adminUser = (await signInWithEmailAndPassword(admin.auth, accountEmail(adminId), adminPassword)).user;
    const adminToken = await adminUser.getIdToken();
    assert.equal((await request(accounts, 'GET')).status, 401);
    assert.equal((await request(accounts, 'DELETE', { uid: adminUser.uid }, adminToken)).status, 403);
    assert.equal((await request(accounts, 'PATCH', { uid: adminUser.uid, role: 'user' }, adminToken)).status, 409);

    const res = await request(accounts, 'POST', { loginId, name: '팀원', role: 'admin' }, adminToken);
    assert.equal(res.status, 200);
    const { account } = res.result;
    assert.equal(account.status, 'active');
    assert.equal(account.role, 'user');
    assert.equal((await request(accounts, 'POST', { loginId, name: '중복' }, adminToken)).status, 409);
    const user = (await signInWithEmailAndPassword(member.auth, accountEmail(loginId), initialPassword)).user;
    const token = await user.getIdToken();
    assert.equal((await request(accounts, 'GET', null, token)).status, 403);
    assert.equal((await request(members, 'GET')).status, 401);
    const publicMembers = (await request(members, 'GET', null, token)).result.members;
    assert.equal(publicMembers.length, 2);
    assert.ok(publicMembers.some((entry) => entry.uid === user.uid));
    assert.deepEqual(Object.keys(publicMembers[0]).sort(), ['name', 'uid']);
    assert.ok((await request(members, 'GET', null, adminToken)).result.members.every((entry) => entry.loginId));
    assert.equal((await request(accounts, 'DELETE', { uid: account.uid }, token)).status, 403);
    assert.equal((await getDocFromServer(docFor(member, 'users', account.uid))).data().role, 'user');
    await assert.rejects(updateDoc(docFor(member, 'users', account.uid), { role: 'admin' }), { code: 'permission-denied' });
    assert.equal((await request(accounts, 'PATCH', { uid: account.uid, role: 'admin' })).status, 401);
    assert.equal((await request(accounts, 'PATCH', { uid: account.uid, role: 'admin' }, token)).status, 403);
    assert.equal((await request(accounts, 'PATCH', { uid: account.uid, role: 'owner' }, adminToken)).status, 400);
    assert.equal((await request(accounts, 'PATCH', { role: 'admin' }, adminToken)).status, 400);
    assert.equal((await request(accounts, 'PATCH', { uid: 'missing-account', role: 'admin' }, adminToken)).status, 404);
    const deletingProfile = models.db.doc('users/deleting-account');
    await deletingProfile.set({ loginId: 'deleting.member', name: '삭제 중', role: 'user', status: 'deleting' });
    assert.equal((await request(accounts, 'PATCH', { uid: deletingProfile.id, role: 'admin' }, adminToken)).status, 409);
    await deletingProfile.delete();

    const promoted = await request(accounts, 'PATCH', { uid: account.uid, role: 'admin' }, adminToken);
    assert.equal(promoted.status, 200);
    assert.equal(promoted.result.account.role, 'admin');
    assert.equal((await getDocFromServer(docFor(member, 'users', account.uid))).data().role, 'admin');
    // The existing session gains and loses both API and Firestore access without a new token.
    assert.equal((await request(accounts, 'GET', null, token)).status, 200);
    assert.equal((await request(accounts, 'DELETE', { uid: account.uid }, adminToken)).status, 403);
    const teamRef = docFor(member, 'config', 'team');
    const team = (await getDocFromServer(teamRef)).data();
    await updateDoc(teamRef, { teamName: team.teamName });
    assert.equal((await request(accounts, 'PATCH', { uid: account.uid, role: 'user' }, adminToken)).status, 200);
    assert.equal((await request(accounts, 'GET', null, token)).status, 403);
    await assert.rejects(updateDoc(teamRef, { teamName: team.teamName }), { code: 'permission-denied' });
    assert.equal((await request(accounts, 'PATCH', { uid: account.uid, role: 'admin' }, adminToken)).status, 200);
    assert.equal((await request(accounts, 'PATCH', { uid: account.uid, role: 'user' }, token)).status, 200);
    assert.equal((await request(accounts, 'PATCH', { uid: account.uid, role: 'admin' }, adminToken)).status, 200);

    // Concurrent self-demotions must still leave one active admin.
    const demotions = await Promise.all([
      request(accounts, 'PATCH', { uid: adminUser.uid, role: 'user' }, adminToken),
      request(accounts, 'PATCH', { uid: account.uid, role: 'user' }, token),
    ]);
    assert.deepEqual(demotions.map(({ status }) => status).sort(), [200, 409]);
    if (demotions[0].status === 200) {
      assert.equal((await request(accounts, 'GET', null, adminToken)).status, 403);
      assert.equal((await request(accounts, 'PATCH', { uid: adminUser.uid, role: 'admin' }, token)).status, 200);
    }
    assert.equal((await request(accounts, 'PATCH', { uid: account.uid, role: 'user' }, adminToken)).status, 200);
    assert.equal((await getDocFromServer(docFor(member, 'users', account.uid))).data().role, 'user');
    assert.equal((await request(accounts, 'GET', null, token)).status, 403);
    assert.equal((await getDocFromServer(docFor(member, 'weeks', weekDate))).data().positionCount, 11);
    assert.equal((await getDocsFromServer(collection(member.db, 'weeks', weekDate, 'positions'))).size, 11);

    // Neither unversioned changes nor direct writes by a member can edit the playlist.
    const song = { title: '테스트 곡', videoId: 'M7lc1UVf-VE', order: 0 };
    await assert.rejects(setDoc(docFor(member, 'weeks', weekDate, 'songs', 'first'), song), { code: 'permission-denied' });
    await assert.rejects(setDoc(docFor(admin, 'weeks', weekDate, 'songs', 'first'), song), { code: 'permission-denied' });
    const songBatch = writeBatch(admin.db);
    songBatch.update(docFor(admin, 'weeks', weekDate), { songsRevision: 1 });
    songBatch.set(docFor(admin, 'weeks', weekDate, 'songs', 'first'), song);
    await songBatch.commit();
    assert.equal((await getDocFromServer(docFor(member, 'weeks', weekDate, 'songs', 'first'))).data().videoId, song.videoId);

    const weekBatch = writeBatch(admin.db);
    weekBatch.set(docFor(admin, 'weeks', newSunday), { sunday: newSunday, positionCount: 11, positionsRevision: 0, songsRevision: 0 });
    for (let i = 0; i < 11; i += 1) {
      weekBatch.set(docFor(admin, 'weeks', newSunday, 'positions', 'p' + i), { role: 'Role ' + i, assignees: [], order: i });
    }
    await weekBatch.commit();
    const positionBatch = writeBatch(admin.db);
    positionBatch.update(docFor(admin, 'weeks', newSunday), { positionsRevision: 1 });
    for (let i = 0; i < 11; i += 1) {
      positionBatch.update(docFor(admin, 'weeks', newSunday, 'positions', 'p' + i), { assignees: ['이름'] });
    }
    await positionBatch.commit();
    assert.equal((await getDocsFromServer(collection(member.db, 'weeks', newSunday, 'positions'))).size, 11);
    assert.match(seed(), new RegExp('Imported 0 weeks; skipped ' + retainedSeed.length));
    assert.equal((await getDocFromServer(docFor(member, 'weeks', weekDate, 'songs', 'first'))).exists(), true);

    // Deleting a date removes its assignments and playlist atomically, with admin and revision checks.
    const weekSong = writeBatch(admin.db);
    weekSong.update(docFor(admin, 'weeks', newSunday), { songsRevision: 1 });
    weekSong.set(docFor(admin, 'weeks', newSunday, 'songs', 'first'), song);
    await weekSong.commit();
    const deletion = { sunday: newSunday, positionsRevision: 1, songsRevision: 1 };
    assert.equal((await request(weeks, 'DELETE', deletion)).status, 401);
    assert.equal((await request(weeks, 'DELETE', deletion, token)).status, 403);
    assert.equal((await request(weeks, 'DELETE', { ...deletion, sunday: '../bad' }, adminToken)).status, 400);
    assert.equal((await request(weeks, 'DELETE', { ...deletion, positionsRevision: 0 }, adminToken)).status, 409);
    assert.equal((await request(weeks, 'DELETE', { ...deletion, songsRevision: 0 }, adminToken)).status, 409);
    const deletedWeek = models.db.doc('weeks/' + newSunday);
    assert.equal((await deletedWeek.collection('positions').get()).size, 11);
    assert.equal((await deletedWeek.collection('songs').get()).size, 1);
    assert.deepEqual(await request(weeks, 'DELETE', deletion, adminToken), { status: 200, result: { deleted: true } });
    assert.equal((await deletedWeek.get()).exists, false);
    assert.equal((await deletedWeek.collection('positions').get()).size, 0);
    assert.equal((await deletedWeek.collection('songs').get()).size, 0);
    assert.equal((await request(weeks, 'DELETE', deletion, adminToken)).status, 404);
    assert.equal((await getDocFromServer(docFor(member, 'weeks', weekDate, 'songs', 'first'))).exists(), true);

    // Position saves use account identities and validate capacity, membership and concurrency on the server.
    const assignmentDate = upcomingSunday(new Date(future + 21 * 86400000));
    const assignmentWeek = models.db.doc('weeks/' + assignmentDate);
    await assignmentWeek.set({ sunday: assignmentDate, positionCount: 1, positionsRevision: 0, songsRevision: 0 });
    await assignmentWeek.collection('positions').doc('old-congregation').set({ role: '회중', assignees: ['이전 회중'], order: 0 });
    await assignmentWeek.collection('songs').doc('kept').set(song);
    const assignments = { kind: 'positions', sunday: assignmentDate, revision: 0, entries: [
      { id: 'piano', role: '피아노', assigneeIds: [user.uid], assignees: ['조작된 이름'] },
      { id: 'singers', role: '싱어', assigneeIds: [adminUser.uid] },
    ] };
    assert.equal((await request(weeks, 'POST', assignments)).status, 401);
    assert.equal((await request(weeks, 'POST', assignments, token)).status, 403);
    assert.equal((await request(weeks, 'POST', { ...assignments, entries: [{ id: 'piano', role: '피아노', assigneeIds: [user.uid, adminUser.uid] }] }, adminToken)).status, 400);
    assert.equal((await request(weeks, 'POST', { ...assignments, entries: assignments.entries.map((entry) => ({ ...entry, assigneeIds: [user.uid] })) }, adminToken)).status, 400);
    assert.equal((await request(weeks, 'POST', { ...assignments, entries: [{ id: 'piano', role: '피아노', assigneeIds: ['unknown-member'] }] }, adminToken)).status, 409);
    assert.equal((await request(weeks, 'POST', assignments, adminToken)).status, 200);
    const savedPiano = await getDocFromServer(docFor(member, 'weeks', assignmentDate, 'positions', 'piano'));
    assert.deepEqual(savedPiano.data().assignees, ['팀원']);
    assert.deepEqual(savedPiano.data().assigneeIds, [user.uid]);
    assert.equal((await assignmentWeek.collection('positions').doc('old-congregation').get()).exists, false);
    assert.equal((await request(weeks, 'POST', assignments, adminToken)).status, 409);
    const singersOnly = [{ id: 'singers', role: '싱어', assigneeIds: [user.uid, adminUser.uid] }];
    assert.equal((await request(weeks, 'POST', { ...assignments, revision: 1, entries: singersOnly }, adminToken)).status, 200);
    assert.equal((await assignmentWeek.collection('positions').get()).size, 1);
    assert.equal((await request(weeks, 'POST', { ...assignments, revision: 2, entries: singersOnly.map((entry) => ({ ...entry, assigneeIds: [] })) }, adminToken)).status, 200);
    assert.deepEqual((await assignmentWeek.collection('positions').doc('singers').get()).data().assigneeIds, []);
    assert.equal((await assignmentWeek.collection('songs').doc('kept').get()).exists, true);
    assert.equal((await assignmentWeek.get()).data().songsRevision, 0);

    assert.equal((await request(board, 'GET')).status, 401);
    assert.equal((await request(board, 'POST', { type: 'post', text: '  ' }, token)).status, 400);
    const created = await request(board, 'POST', { type: 'post', text: '익명 본문', author: '테스트' }, token);
    assert.equal(created.status, 200);
    const post = created.result.post;
    const postRef = models.db.doc('boardPosts/' + post.id);
    const storedPost = (await postRef.get()).data();
    assert.deepEqual(Object.keys(storedPost).sort(), ['commentCount', 'createdAt', 'expiresAt', 'ownerKey', 'text']);
    assert.match(storedPost.ownerKey, /^[a-f0-9]{64}$/);
    assert.ok(!JSON.stringify(storedPost).includes(user.uid));
    assert.equal(post.canDelete, true);
    assert.ok(!Object.hasOwn(post, 'ownerKey'));
    await assert.rejects(getDocFromServer(docFor(member, 'boardPosts', post.id)), { code: 'permission-denied' });
    const replied = await request(board, 'POST', { type: 'comment', postId: post.id, text: '익명 댓글', uid: user.uid }, adminToken);
    assert.equal(replied.status, 200);
    assert.deepEqual(Object.keys((await postRef.collection('comments').doc(replied.result.comment.id).get()).data()).sort(), ['createdAt', 'text']);
    assert.equal((await request(board, 'GET', null, token, { postId: post.id })).result.comments[0].id, replied.result.comment.id);

    const expiredPost = models.db.collection('boardPosts').doc();
    await expiredPost.set({ text: '만료됨', createdAt: Timestamp.fromMillis(0), expiresAt: Timestamp.fromMillis(1), commentCount: 1 });
    const expiredComment = await expiredPost.collection('comments').add({ text: '만료 댓글', createdAt: Timestamp.fromMillis(0) });
    const expiredWeek = models.db.doc('weeks/2020-01-05');
    await expiredWeek.set({ sunday: '2020-01-05', positionCount: 1, positionsRevision: 0, songsRevision: 0 });
    const expiredPosition = await expiredWeek.collection('positions').add({ role: '보컬', assignees: [], order: 0 });
    const expiredSong = await expiredWeek.collection('songs').add(song);

    const listed = await request(board, 'GET', null, token);
    assert.deepEqual(listed.result.posts.map(({ id, commentCount }) => [id, commentCount]), [[post.id, 1]]);
    assert.equal((await request(board, 'GET', null, token, { postId: expiredPost.id })).status, 404);
    assert.equal((await request(board, 'POST', { type: 'comment', postId: expiredPost.id, text: '만료됨' }, token)).status, 404);
    assert.equal((await request(retention, 'GET', null, adminToken)).status, 401);
    assert.equal((await expiredWeek.get()).exists, true);
    const cleanup = await request(retention, 'GET', null, process.env.CRON_SECRET);
    assert.deepEqual(cleanup, { status: 200, result: { removed: { weeks: 1, posts: 1 } } });
    for (const deleted of [expiredWeek, expiredPosition, expiredSong, expiredPost, expiredComment]) {
      assert.equal((await deleted.get()).exists, false);
    }
    assert.equal((await postRef.get()).exists, true);
    assert.equal((await models.db.doc('weeks/' + weekDate).get()).exists, true);
    assert.deepEqual((await request(retention, 'GET', null, process.env.CRON_SECRET)).result.removed, { weeks: 0, posts: 0 });

    const ownerView = (await request(board, 'GET', null, token)).result.posts[0];
    const otherView = (await request(board, 'GET', null, adminToken)).result.posts[0];
    assert.equal(ownerView.canDelete, true);
    assert.deepEqual(otherView, { ...ownerView, canDelete: false });
    assert.ok(!Object.hasOwn(ownerView, 'ownerKey'));
    assert.equal((await request(board, 'DELETE', { postId: post.id })).status, 401);
    assert.equal((await request(board, 'DELETE', { postId: post.id, uid: user.uid }, adminToken)).status, 403);
    assert.equal((await postRef.get()).exists, true);
    const legacyPost = await models.db.collection('boardPosts').add({
      text: '예전 익명 글', createdAt: storedPost.createdAt, expiresAt: storedPost.expiresAt, commentCount: 0,
    });
    assert.equal((await request(board, 'DELETE', { postId: legacyPost.id }, token)).status, 403);
    assert.equal((await request(board, 'GET', null, token)).result.posts.find(({ id }) => id === legacyPost.id).canDelete, false);
    assert.equal((await request(board, 'DELETE', { postId: post.id }, token)).status, 200);
    assert.equal((await postRef.get()).exists, false);
    assert.equal((await postRef.collection('comments').doc(replied.result.comment.id).get()).exists, false);
    assert.equal((await request(board, 'GET', null, token, { postId: post.id })).status, 404);
    assert.equal((await request(board, 'GET', null, token)).result.posts.some(({ id }) => id === post.id), false);

    // A playlist and its notification commit together; stale or unchanged saves do not notify again.
    const songSunday = upcomingSunday(new Date(future + 14 * 86400000));
    await models.db.doc('weeks/' + songSunday).set({ sunday: songSunday, positionCount: 0, positionsRevision: 0, songsRevision: 0 });
    const songSave = { sunday: songSunday, revision: 0, entries: [{ id: 'song1', title: song.title, videoId: song.videoId }] };
    assert.equal((await request(weeks, 'POST', songSave)).status, 401);
    assert.equal((await request(weeks, 'POST', songSave, token)).status, 403);
    assert.equal((await request(weeks, 'POST', { ...songSave, entries: [{ ...songSave.entries[0], videoId: 'invalid' }] }, adminToken)).status, 400);
    assert.equal((await request(weeks, 'POST', songSave, adminToken)).status, 200);
    const songAlertId = 'songs-' + songSunday + '-1';
    assert.equal((await models.db.doc('notificationEvents/' + songAlertId).get()).exists, true);
    assert.equal((await request(weeks, 'POST', songSave, adminToken)).status, 409);
    assert.equal((await request(weeks, 'POST', { ...songSave, revision: 1 }, adminToken)).status, 200);
    assert.equal((await models.db.doc('notificationEvents/songs-' + songSunday + '-2').get()).exists, false);
    assert.equal((await request(weeks, 'POST', { ...songSave, revision: 2, entries: [] }, adminToken)).status, 200);
    assert.equal((await models.db.doc('notificationEvents/songs-' + songSunday + '-3').get()).exists, false);

    // Response songs are optional, limited to one, and saved atomically with the regular playlist.
    const responseSunday = upcomingSunday(new Date(future + 28 * 86400000));
    const responseWeek = models.db.doc('weeks/' + responseSunday);
    await responseWeek.set({ sunday: responseSunday, positionCount: 0, positionsRevision: 0, songsRevision: 0 });
    const responseSong = { id: 'response', title: '결단 테스트 곡', videoId: song.videoId, section: 'response' };
    const responseSave = { sunday: responseSunday, revision: 0, entries: [responseSong, songSave.entries[0]] };
    assert.equal((await request(weeks, 'POST', responseSave, token)).status, 403);
    assert.equal((await request(weeks, 'POST', { ...responseSave, entries: [responseSong, { ...responseSong, id: 'second' }] }, adminToken)).status, 400);
    assert.equal((await request(weeks, 'POST', { ...responseSave, entries: [{ ...responseSong, section: 'invalid' }] }, adminToken)).status, 400);
    assert.equal((await request(weeks, 'POST', responseSave, adminToken)).status, 200);
    const savedResponse = (await getDocFromServer(docFor(member, 'weeks', responseSunday, 'songs', 'response'))).data();
    assert.equal(savedResponse.section, 'response');
    assert.equal(savedResponse.order, 1);
    assert.equal((await responseWeek.collection('songs').doc('song1').get()).data().order, 0);
    assert.equal((await request(weeks, 'POST', { ...responseSave, revision: 1 }, adminToken)).status, 200);
    assert.equal((await models.db.doc('notificationEvents/songs-' + responseSunday + '-2').get()).exists, false);
    assert.equal((await request(weeks, 'POST', { ...responseSave, revision: 2, entries: [{ ...responseSong, title: '수정한 결단 테스트 곡' }, songSave.entries[0]] }, adminToken)).status, 200);
    assert.equal((await models.db.doc('notificationEvents/songs-' + responseSunday + '-3').get()).exists, true);
    assert.equal((await request(weeks, 'POST', { ...responseSave, revision: 3, entries: songSave.entries }, adminToken)).status, 200);
    assert.equal((await responseWeek.collection('songs').doc('response').get()).exists, false);
    assert.equal((await request(weeks, 'POST', { ...responseSave, revision: 4, entries: [responseSong] }, adminToken)).status, 200);
    assert.equal((await responseWeek.collection('songs').get()).size, 1);
    const regularThirty = Array.from({ length: 30 }, (_, index) => ({ ...songSave.entries[0], id: 'song-' + index }));
    assert.equal((await request(weeks, 'POST', { ...responseSave, revision: 5, entries: [...regularThirty, responseSong] }, adminToken)).status, 200);
    assert.equal((await responseWeek.collection('songs').get()).size, 31);
    assert.equal((await request(weeks, 'POST', { ...responseSave, revision: 6, entries: [...regularThirty, { ...songSave.entries[0], id: 'extra-regular' }] }, adminToken)).status, 400);
    assert.equal((await responseWeek.get()).data().songsRevision, 6);

    assert.equal((await request(notifications, 'GET')).status, 401);
    await Promise.all([ensureWeeklyReminder(models.db), ensureWeeklyReminder(models.db)]);
    const inbox = (await request(notifications, 'GET', null, token)).result;
    assert.equal(inbox.notifications.filter((event) => event.type === 'positions').length, 1);
    assert.equal(inbox.notifications.some((event) => event.type === 'post'), false);
    assert.ok(inbox.notifications.some((event) => event.type === 'comment'));
    const adminInbox = (await request(notifications, 'GET', null, adminToken)).result;
    assert.ok(adminInbox.notifications.some((event) => event.id === 'post-' + post.id));
    assert.equal(adminInbox.notifications.some((event) => event.type === 'comment'), false);
    assert.equal((await request(notifications, 'PATCH', { id: 'post-' + post.id }, token)).status, 404);
    assert.ok(!JSON.stringify(inbox).includes('actorKey'));
    assert.ok(!JSON.stringify(adminInbox).includes('actorKey'));
    assert.ok(inbox.notifications.some((event) => event.id === songAlertId));
    assert.deepEqual((await request(notifications, 'GET', null, token, { version: inbox.version })).result, { unchanged: true, version: inbox.version });
    await assert.rejects(getDocFromServer(docFor(member, 'notificationEvents', songAlertId)), { code: 'permission-denied' });
    assert.equal((await request(notifications, 'PATCH', { id: songAlertId, uid: adminUser.uid }, token)).status, 200);
    const changedInbox = (await request(notifications, 'GET', null, token, { version: inbox.version })).result;
    assert.notEqual(changedInbox.version, inbox.version);
    assert.ok(changedInbox.notifications.find((event) => event.id === songAlertId).read);
    assert.equal((await request(notifications, 'GET', null, token)).result.notifications.find((event) => event.id === songAlertId).read, true);
    assert.equal((await request(notifications, 'GET', null, adminToken)).result.notifications.find((event) => event.id === songAlertId).read, false);
    assert.equal((await request(notifications, 'PATCH', { all: true }, token)).status, 200);
    assert.equal((await request(notifications, 'GET', null, token)).result.unreadCount, 0);
    assert.equal((await request(notifications, 'DELETE', { id: songAlertId }, token)).status, 200);
    assert.equal((await request(notifications, 'GET', null, token)).result.notifications.some((event) => event.id === songAlertId), false);
    assert.equal((await request(notifications, 'GET', null, adminToken)).result.notifications.some((event) => event.id === songAlertId), true);
    assert.equal((await request(notifications, 'DELETE', { all: true }, token)).status, 200);
    assert.equal((await request(notifications, 'GET', null, token)).result.notifications.length, 0);
    assert.equal((await request(notifications, 'PATCH', { id: '../invalid' }, token)).status, 400);

    // Exercise device ownership and FCM responses with a fake sender, never contacting real devices.
    const deviceToken = 'demo-device-member-token-123456789';
    const adminDeviceToken = 'demo-device-admin-token-123456789';
    assert.equal((await request(push, 'POST', { token: deviceToken })).status, 401);
    assert.equal((await request(push, 'POST', { token: 'bad' }, token)).status, 400);
    assert.equal((await request(push, 'POST', { token: deviceToken, uid: adminUser.uid }, token)).status, 200);
    assert.equal((await request(push, 'POST', { token: adminDeviceToken }, adminToken)).status, 200);
    assert.equal((await request(push, 'DELETE', { token: adminDeviceToken }, token)).status, 200);
    assert.equal((await models.db.collection('pushSubscriptions').get()).size, 2);
    assert.equal((await request(push, 'POST', { action: 'test', token: adminDeviceToken }, token)).status, 409);
    const testSent = [];
    await sendTestPush(models.db, user.uid, deviceToken, { origin: 'https://zamar.example', messaging: {
      send: async (payload) => { testSent.push(payload); return 'demo-message'; },
    } });
    assert.equal(testSent.length, 1);
    assert.equal(testSent[0].token, deviceToken);
    assert.equal(testSent[0].data.href, '#/account');
    await assert.rejects(sendTestPush(models.db, user.uid, deviceToken, { origin: 'https://zamar.example', messaging: {
      send: async () => { throw Object.assign(new Error('provider detail'), { code: 'messaging/insufficient-permission' }); },
    } }), (error) => error.status === 503 && error.message.includes('서비스 계정 권한') && !error.message.includes('provider detail'));
    for (const type of ['post', 'comment']) {
      const ownEventId = type + '-author-exclusion';
      await models.db.doc('notificationEvents/' + ownEventId).create(notificationRecord(type, {
        postId: legacyPost.id, actorKey: notificationActorKey(ownEventId, user.uid),
      }));
      const sent = [];
      await dispatchNotification(models.db, ownEventId, { origin: 'https://zamar.example', messaging: {
        sendEachForMulticast: async (payload) => {
          sent.push(...payload.tokens);
          return { responses: payload.tokens.map(() => ({ success: true })) };
        },
      } });
      assert.deepEqual(sent, [adminDeviceToken]);
    }
    const pushEventId = 'push-integration-check';
    await models.db.doc('notificationEvents/' + pushEventId).create(notificationRecord('post', { postId: legacyPost.id }));
    let calls = 0;
    const fakeMessaging = { sendEachForMulticast: async (payload) => {
      calls++;
      assert.ok(payload.webpush.fcmOptions.link.startsWith('https://zamar.example/#/board?post='));
      assert.ok(payload.data.href.includes('notice=' + pushEventId));
      assert.ok(!JSON.stringify(payload.data).includes('익명 본문'));
      return { responses: payload.tokens.map((value) => value === deviceToken ? { success: true } : { success: false, error: { code: 'messaging/registration-token-not-registered' } }) };
    } };
    const options = { messaging: fakeMessaging, origin: 'https://zamar.example' };
    await dispatchNotification(models.db, pushEventId, options);
    await dispatchNotification(models.db, pushEventId, options);
    assert.equal(calls, 1);
    assert.equal((await models.db.collection('pushSubscriptions').get()).size, 1);
    assert.equal((await request(notifications, 'GET', null, token)).result.notifications.find((event) => event.id === pushEventId).read, false);
    assert.equal((await request(board, 'GET', null, token, { view: 'post', postId: legacyPost.id })).status, 200);

    // A transient failure retries only the undelivered device, and a concurrent dispatcher shares its lease.
    await request(push, 'POST', { token: adminDeviceToken }, adminToken);
    const retryId = 'push-retry-check';
    await models.db.doc('notificationEvents/' + retryId).create(notificationRecord('post', { postId: legacyPost.id }));
    const delivered = [];
    let retryCalls = 0;
    let releaseDelivery;
    let signalStarted;
    const deliveryStarted = new Promise((resolve) => { signalStarted = resolve; });
    const release = new Promise((resolve) => { releaseDelivery = resolve; });
    const retryMessaging = { sendEachForMulticast: async (payload) => {
      retryCalls++;
      if (retryCalls === 1) { signalStarted(); await release; }
      return { responses: payload.tokens.map((value) => {
        if (value === adminDeviceToken && retryCalls === 1) return { success: false, error: { code: 'messaging/server-unavailable' } };
        delivered.push(value);
        return { success: true };
      }) };
    } };
    const firstDelivery = dispatchNotification(models.db, retryId, { messaging: retryMessaging, origin: options.origin });
    await deliveryStarted;
    await dispatchNotification(models.db, retryId, { messaging: retryMessaging, origin: options.origin });
    releaseDelivery();
    await firstDelivery;
    assert.equal(retryCalls, 1);
    assert.equal((await models.db.doc('notificationEvents/' + retryId).get()).data().pushState, 'pending');
    await dispatchNotification(models.db, retryId, { messaging: retryMessaging, origin: options.origin });
    assert.equal(retryCalls, 2);
    assert.equal(delivered.filter((value) => value === deviceToken).length, 1);
    assert.equal(delivered.filter((value) => value === adminDeviceToken).length, 1);
    await request(push, 'DELETE', { token: adminDeviceToken }, adminToken);

    await reauthenticateWithCredential(user, EmailAuthProvider.credential(accountEmail(loginId), initialPassword));
    await updatePassword(user, changedPassword);
    await assert.rejects(signInWithEmailAndPassword(member.auth, accountEmail(loginId), initialPassword));
    await signInWithEmailAndPassword(member.auth, accountEmail(loginId), changedPassword);
    assert.equal((await request(accounts, 'DELETE', { uid: account.uid }, adminToken)).status, 200);
    assert.equal((await request(accounts, 'DELETE', { uid: account.uid }, adminToken)).status, 200);
    await assert.rejects(getDocFromServer(docFor(member, 'weeks', weekDate)), { code: 'permission-denied' });
    assert.equal((await request(board, 'GET', null, token)).status, 401);
    await assert.rejects(models.auth.getUser(account.uid), { code: 'auth/user-not-found' });
    assert.equal((await models.db.doc('notificationReceipts/' + account.uid).get()).exists, false);
    assert.equal((await models.db.collection('pushSubscriptions').get()).size, 0);
  } finally {
    await Promise.all([terminate(admin.db), terminate(member.db)]);
    await Promise.all([deleteApp(admin.app), deleteApp(member.app)]);
    await models.db.terminate();
  }
});
