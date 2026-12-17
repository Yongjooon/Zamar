import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import jsQR from 'jsqr';
import { ESCAPE_CLUES, escapeScanRemainingSeconds, escapeScanWaitMessage, escapeView, isEscapeManager } from '../shared/escape.js';
import { ESCAPE_SCAN_COOLDOWN_MS, ESCAPE_TRAPS } from '../server/escape-traps.js';
import { listEscapeProgress, loadEscapeProgress, resetEscapeProgress, updateEscapeProgress } from '../server/escape.js';
import { ESCAPE_HINTS, remainingEscapeHints } from '../src/data/escapeHints.js';

// Read PNGs with the PNG decoder used by our declared qrcode generator dependency.
const { PNG } = createRequire(import.meta.resolve('qrcode'))('pngjs');

function memoryDatabase() {
  const records = new Map();
  let queue = Promise.resolve();
  const snapshot = (key) => ({ data: () => structuredClone(records.get(key)) });
  function collection(name, filters = [], fields) {
    return {
      doc: (uid) => ({ key: name + '/' + uid, get: async () => snapshot(name + '/' + uid) }),
      where: (field, operator, value) => {
        assert.equal(operator, '==');
        return collection(name, [...filters, [field, value]], fields);
      },
      select: (...selected) => collection(name, filters, selected),
      get: async () => ({ docs: [...records.entries()]
        .filter(([key, record]) => key.startsWith(name + '/') && filters.every(([field, value]) => record[field] === value))
        .map(([key, record]) => ({ id: key.slice(name.length + 1), data: () => structuredClone(fields ? Object.fromEntries(fields.map((field) => [field, record[field]])) : record) })),
      }),
    };
  }
  return {
    records,
    collection,
    runTransaction(action) {
      const next = queue.then(async () => {
        const writes = [];
        const result = await action({
          get: async (ref) => snapshot(ref.key),
          set: (ref, record) => {
            const saved = { ...record };
            delete saved.updatedAt;
            writes.push([ref.key, structuredClone(saved)]);
          },
        });
        for (const [key, value] of writes) records.set(key, value);
        return result;
      });
      queue = next.catch(() => {});
      return next;
    },
  };
}

test('each delivered QR PNG is decodable and maps to its own digit in 6371', () => {
  assert.equal(ESCAPE_CLUES.map(({ digit }) => digit).join(''), '6371');
  assert.equal(new Set(ESCAPE_CLUES.map(({ token }) => token)).size, 4);
  for (const [index, { token, id, digit }] of ESCAPE_CLUES.entries()) {
    const frame = PNG.sync.read(readFileSync(new URL(`../output/escape-qr/qr-${index + 1}.png`, import.meta.url)));
    const data = new Uint8ClampedArray(frame.data.buffer, frame.data.byteOffset, frame.data.byteLength);
    assert.equal(jsQR(data, frame.width, frame.height).data, token);
    const view = escapeView({ opened: [id] });
    assert.equal(view.digits[index], digit);
    assert.equal(view.digits.filter((value) => value !== '?').length, 1);
    assert.equal(view.found, 1);
  }
});

test('out-of-order and repeated scans persist per account without duplicate progress', async () => {
  const db = memoryDatabase();
  const scan = (index, uid = 'alice', round = 0) => updateEscapeProgress(db, uid, { action: 'scan', code: ESCAPE_CLUES[index].token, round });
  assert.deepEqual((await loadEscapeProgress(db, 'alice')).progress.digits, ['?', '?', '?', '?']);
  assert.deepEqual((await scan(2)).progress.digits, ['?', '?', '7', '?']);
  assert.equal((await scan(2)).alreadyFound, true);
  assert.equal((await loadEscapeProgress(db, 'alice')).progress.found, 1);
  assert.equal((await loadEscapeProgress(db, 'bob')).progress.found, 0);
  await Promise.all([scan(3), scan(0)]);
  const final = await scan(1);
  assert.equal(final.progress.digits.join(''), '6371');
  assert.equal(final.progress.complete, true);
  assert.deepEqual((await loadEscapeProgress(db, 'alice')).progress, final.progress);
  assert.equal((await loadEscapeProgress(db, 'bob')).progress.complete, false);
});

test('completion confirmation persists without clearing digits and is safe to repeat', async () => {
  const db = memoryDatabase();
  await assert.rejects(updateEscapeProgress(db, 'alice', { action: 'acknowledge', round: 0 }), { status: 409 });
  for (const { token } of ESCAPE_CLUES) await updateEscapeProgress(db, 'alice', { action: 'scan', code: token, round: 0 });
  assert.equal((await loadEscapeProgress(db, 'alice')).progress.acknowledged, false);
  const confirmed = await updateEscapeProgress(db, 'alice', { action: 'acknowledge', round: 0 });
  assert.deepEqual(confirmed.progress, { round: 0, found: 4, complete: true, acknowledged: true, digits: ['6', '3', '7', '1'], scanBlockedUntil: 0, penaltyCount: 0 });
  assert.deepEqual((await updateEscapeProgress(db, 'alice', { action: 'acknowledge', round: 0 })).progress, confirmed.progress);
  assert.deepEqual((await loadEscapeProgress(db, 'alice')).progress, confirmed.progress);
  assert.deepEqual((await updateEscapeProgress(db, 'alice', { action: 'scan', code: ESCAPE_CLUES[0].token, round: 0 })).progress, confirmed.progress);
  assert.equal((await loadEscapeProgress(db, 'bob')).progress.acknowledged, false);
  await assert.rejects(updateEscapeProgress(db, 'alice', { action: 'reset', round: 0 }), { status: 400 });
  assert.deepEqual((await loadEscapeProgress(db, 'alice')).progress, confirmed.progress);
});

test('every QR scan order has the same four progress steps and fixed digit positions', async () => {
  function permutations(values) {
    return values.length ? values.flatMap((value) => permutations(values.filter((item) => item !== value)).map((rest) => [value, ...rest])) : [[]];
  }
  for (const order of permutations(ESCAPE_CLUES)) {
    const db = memoryDatabase();
    const opened = new Set();
    for (const clue of order) {
      opened.add(clue.id);
      const { progress } = await updateEscapeProgress(db, 'alice', { action: 'scan', code: clue.token, round: 0 });
      assert.equal(progress.found, opened.size);
      assert.equal(progress.complete, opened.size === 4);
      assert.deepEqual(progress.digits, ESCAPE_CLUES.map(({ id, digit }) => opened.has(id) ? digit : '?'));
      assert.deepEqual((await loadEscapeProgress(db, 'alice')).progress, progress);
    }
  }
});

test('existing progress remains readable and stale requests cannot overwrite it', async () => {
  const db = memoryDatabase();
  db.records.set('escapeProgress/alice', { round: 3, opened: ['courtyard', 'courtyard', 'unknown'] });
  assert.deepEqual((await loadEscapeProgress(db, 'alice')).progress, {
    round: 3, digits: ['?', '?', '7', '?'], found: 1, complete: false, acknowledged: false,
    scanBlockedUntil: 0, penaltyCount: 0,
  });
  await assert.rejects(updateEscapeProgress(db, 'alice', { action: 'scan', code: ESCAPE_CLUES[0].token, round: 0 }), { status: 409 });
  db.records.set('escapeProgress/alice', { round: 3, opened: ESCAPE_CLUES.map(({ id }) => id) });
  assert.equal((await loadEscapeProgress(db, 'alice')).progress.acknowledged, false);
  assert.equal((await updateEscapeProgress(db, 'alice', { action: 'acknowledge', round: 3 })).progress.acknowledged, true);
});

test('unknown QR data and invalid requests never create progress', async () => {
  const db = memoryDatabase();
  for (const body of [undefined, { action: 'scan', code: '6371', round: 0 }, { action: 'scan', code: 'https://example.com', round: 0 }, { action: 'reset', round: -1 }]) {
    await assert.rejects(updateEscapeProgress(db, 'alice', body), { status: 400 });
  }
  assert.equal(db.records.size, 0);
});

test('all 25 trap QR images decode and impose exactly three minutes without revealing a digit', async (t) => {
  const now = 1800000000000;
  t.mock.method(Date, 'now', () => now);
  assert.equal(ESCAPE_TRAPS.length, 25);
  assert.equal(new Set(ESCAPE_TRAPS.map(({ filename }) => filename)).size, 25);
  assert.equal(new Set(ESCAPE_TRAPS.slice(23).map(({ token }) => token)).size, 2);
  for (const { filename, token } of ESCAPE_TRAPS) {
    const frame = PNG.sync.read(readFileSync(new URL(`../output/escape-trap-qr/${filename}`, import.meta.url)));
    const decoded = jsQR(new Uint8ClampedArray(frame.data), frame.width, frame.height);
    assert.ok(decoded, filename);
    assert.equal(decoded.data, token, filename);
    assert.ok(!ESCAPE_CLUES.some((clue) => clue.token === token));
    const db = memoryDatabase();
    const result = await updateEscapeProgress(db, 'alice', { action: 'scan', code: decoded.data, round: 0 });
    assert.equal(result.serverNow, now);
    assert.equal(result.scanBlocked, true);
    assert.equal(result.penaltyApplied, true);
    assert.equal(result.progress.scanBlockedUntil, now + 180000);
    assert.equal(result.progress.penaltyCount, 1);
    assert.equal(result.progress.found, 0);
    assert.deepEqual((await loadEscapeProgress(db, 'alice')).progress, result.progress);
  }
});

test('cooldown persists per account, blocks every QR, and does not extend on repeated attempts', async (t) => {
  let now = 1800000000000;
  t.mock.method(Date, 'now', () => now);
  const db = memoryDatabase();
  const scan = (code, uid = 'alice') => updateEscapeProgress(db, uid, { action: 'scan', code, round: 0 });
  await scan(ESCAPE_CLUES[1].token);
  const trap = await scan(ESCAPE_TRAPS[23].token);
  const deadline = now + ESCAPE_SCAN_COOLDOWN_MS;
  assert.equal(trap.progress.digits.join(''), '?3??');
  now += 1000;
  for (const code of [...ESCAPE_CLUES.map(({ token }) => token), ...ESCAPE_TRAPS.map(({ token }) => token), 'https://example.com', '6371']) {
    const result = await scan(code);
    assert.equal(result.scanBlocked, true);
    assert.equal(result.penaltyApplied, undefined);
    assert.equal(result.progress.scanBlockedUntil, deadline);
    assert.equal(result.progress.penaltyCount, 1);
    assert.equal(result.progress.digits.join(''), '?3??');
  }
  assert.equal((await loadEscapeProgress(db, 'alice')).progress.scanBlockedUntil, deadline);
  assert.equal((await scan(ESCAPE_CLUES[0].token, 'bob')).progress.found, 1);
  assert.equal((await loadEscapeProgress(db, 'bob')).progress.scanBlockedUntil, 0);
  now = deadline - 1;
  assert.equal((await scan(ESCAPE_CLUES[0].token)).scanBlocked, true);
  now = deadline;
  const unlocked = await scan(ESCAPE_CLUES[0].token);
  assert.equal(unlocked.scanBlocked, undefined);
  assert.equal(unlocked.progress.digits.join(''), '63??');
  await assert.rejects(scan('https://example.com'), { status: 400 });
  const repeated = await scan(ESCAPE_TRAPS[24].token);
  assert.equal(repeated.progress.penaltyCount, 2);
  assert.equal(repeated.progress.scanBlockedUntil, deadline + ESCAPE_SCAN_COOLDOWN_MS);
});

test('concurrent trap scans impose one cooldown and prevent a racing clue scan', async (t) => {
  const now = 1800000000000;
  t.mock.method(Date, 'now', () => now);
  const db = memoryDatabase();
  const results = await Promise.all([ESCAPE_TRAPS[23].token, ESCAPE_TRAPS[24].token, ESCAPE_CLUES[0].token]
    .map((code) => updateEscapeProgress(db, 'alice', { action: 'scan', code, round: 0 })));
  assert.ok(results.every((result) => result.scanBlocked));
  assert.equal(results.filter((result) => result.penaltyApplied).length, 1);
  const { progress } = await loadEscapeProgress(db, 'alice');
  assert.equal(progress.found, 0);
  assert.equal(progress.penaltyCount, 1);
});

test('manager sees saved cooldowns and reset clears only the selected account including penalty history', async (t) => {
  const now = 1800000000000;
  t.mock.method(Date, 'now', () => now);
  const db = memoryDatabase();
  db.records.set('users/manager', { loginId: 'jooncode', status: 'active' });
  for (const uid of ['alice', 'bob']) {
    db.records.set('users/' + uid, { loginId: uid, status: 'active' });
    await updateEscapeProgress(db, uid, { action: 'scan', code: '', round: 0 });
  }
  const status = await listEscapeProgress(db);
  assert.equal(status.serverNow, now);
  assert.equal(status.accounts.find(({ uid }) => uid === 'alice').progress.scanBlockedUntil, now + 180000);
  assert.equal(status.accounts.find(({ uid }) => uid === 'alice').progress.penaltyCount, 1);
  const { progress } = await resetEscapeProgress(db, 'alice', 'manager');
  assert.equal(progress.scanBlockedUntil, 0);
  assert.equal(progress.penaltyCount, 0);
  await assert.rejects(updateEscapeProgress(db, 'alice', { action: 'scan', code: '', round: 0 }), { status: 409 });
  assert.equal((await updateEscapeProgress(db, 'alice', { action: 'scan', code: ESCAPE_CLUES[0].token, round: 1 })).progress.found, 1);
  assert.equal((await loadEscapeProgress(db, 'bob')).progress.scanBlockedUntil, now + 180000);
});

test('remaining time rounds up, reaches zero at expiry, and formats the wait notice', () => {
  const progress = { scanBlockedUntil: 180000 };
  assert.equal(escapeScanRemainingSeconds(progress, 0), 180);
  assert.equal(escapeScanRemainingSeconds(progress, 1001), 179);
  assert.equal(escapeScanRemainingSeconds(progress, 179999), 1);
  assert.equal(escapeScanRemainingSeconds(progress, 180000), 0);
  assert.equal(escapeScanRemainingSeconds(progress, 190000), 0);
  assert.equal(escapeScanRemainingSeconds(null, 0), 0);
  assert.equal(escapeScanWaitMessage(180), '3분 이후에 인식 가능합니다.');
  assert.equal(escapeScanWaitMessage(179), '2분 59초 이후에 인식 가능합니다.');
  assert.equal(escapeScanWaitMessage(60), '1분 이후에 인식 가능합니다.');
  assert.equal(escapeScanWaitMessage(1), '1초 이후에 인식 가능합니다.');
});

test('only the active jooncode login is a game manager, regardless of team role', () => {
  assert.equal(isEscapeManager({ loginId: 'jooncode', status: 'active', role: 'user' }), true);
  for (const profile of [undefined, { loginId: 'other', role: 'admin', status: 'active' }, { loginId: 'jooncode', status: 'deleting' }, { loginId: 'jooncode2', status: 'active' }]) {
    assert.equal(isEscapeManager(profile), false);
  }
});

test('status lists each active account with fixed digit slots and refreshes saved progress', async () => {
  const db = memoryDatabase();
  db.records.set('users/alice', { loginId: 'alice', name: '앨리스', status: 'active' });
  db.records.set('users/bob', { loginId: 'bob', name: '밥', status: 'active' });
  db.records.set('users/deleting', { loginId: 'old', status: 'deleting' });
  await updateEscapeProgress(db, 'alice', { action: 'scan', code: ESCAPE_CLUES[2].token, round: 0 });
  let result = await listEscapeProgress(db);
  assert.deepEqual(result.accounts.map(({ loginId, progress }) => [loginId, progress.digits.join('')]), [['alice', '??7?'], ['bob', '????']]);
  await updateEscapeProgress(db, 'alice', { action: 'scan', code: ESCAPE_CLUES[3].token, round: 0 });
  result = await listEscapeProgress(db);
  assert.equal(result.accounts[0].progress.digits.join(''), '??71');
  assert.equal(result.accounts[0].progress.found, 2);
});

test('manager resets only the selected account and stale scans or confirmations cannot restore it', async () => {
  const db = memoryDatabase();
  db.records.set('users/manager', { loginId: 'jooncode', status: 'active', role: 'user' });
  db.records.set('users/alice', { loginId: 'alice', status: 'active', role: 'admin' });
  db.records.set('users/bob', { loginId: 'bob', status: 'active' });
  for (const { token } of ESCAPE_CLUES) await updateEscapeProgress(db, 'alice', { action: 'scan', code: token, round: 0 });
  await updateEscapeProgress(db, 'alice', { action: 'acknowledge', round: 0 });
  await updateEscapeProgress(db, 'bob', { action: 'scan', code: ESCAPE_CLUES[2].token, round: 0 });
  await assert.rejects(resetEscapeProgress(db, 'bob', 'alice'), { status: 403 });
  await assert.rejects(resetEscapeProgress(db, 'missing', 'manager'), { status: 404 });
  await assert.rejects(resetEscapeProgress(db, '../alice', 'manager'), { status: 400 });
  const result = await resetEscapeProgress(db, 'alice', 'manager');
  assert.deepEqual(result.progress, { round: 1, digits: ['?', '?', '?', '?'], found: 0, complete: false, acknowledged: false, scanBlockedUntil: 0, penaltyCount: 0 });
  assert.deepEqual((await loadEscapeProgress(db, 'alice')).progress, result.progress);
  assert.equal((await loadEscapeProgress(db, 'bob')).progress.digits.join(''), '??7?');
  await assert.rejects(updateEscapeProgress(db, 'alice', { action: 'scan', code: ESCAPE_CLUES[0].token, round: 0 }), { status: 409 });
  await assert.rejects(updateEscapeProgress(db, 'alice', { action: 'acknowledge', round: 0 }), { status: 409 });
  assert.equal((await updateEscapeProgress(db, 'alice', { action: 'scan', code: ESCAPE_CLUES[0].token, round: 1 })).progress.found, 1);
  db.records.set('users/manager', { loginId: 'jooncode', status: 'deleting' });
  await assert.rejects(resetEscapeProgress(db, 'alice', 'manager'), { status: 403 });
});

test('status always includes jooncode first with their saved progress and no duplicate row', async () => {
  const db = memoryDatabase();
  const manager = { uid: 'manager', profile: { loginId: 'jooncode', name: '게임 관리자', status: 'active' } };
  db.records.set('users/alice', { loginId: 'alice', name: '앨리스', status: 'active' });
  await updateEscapeProgress(db, manager.uid, { action: 'scan', code: ESCAPE_CLUES[1].token, round: 0 });
  let result = await listEscapeProgress(db, manager);
  assert.equal(result.accounts[0].loginId, 'jooncode');
  assert.equal(result.accounts[0].progress.digits.join(''), '?3??');
  assert.equal(result.accounts.length, 2);
  db.records.set('users/manager', manager.profile);
  result = await listEscapeProgress(db, manager);
  assert.equal(result.accounts[0].uid, manager.uid);
  assert.equal(result.accounts.filter(({ uid }) => uid === manager.uid).length, 1);
  await resetEscapeProgress(db, manager.uid, manager.uid);
  assert.equal((await listEscapeProgress(db, manager)).accounts[0].progress.digits.join(''), '????');
});

test('each of the four hint images is tied to one digit and disappears only when that digit is found', () => {
  assert.equal(ESCAPE_HINTS.length, 4);
  assert.deepEqual(new Set(ESCAPE_HINTS.map(({ clueId }) => clueId)), new Set(ESCAPE_CLUES.map(({ id }) => id)));
  for (const hint of ESCAPE_HINTS) {
    const frame = PNG.sync.read(readFileSync(new URL('../public' + hint.src, import.meta.url)));
    assert.ok(frame.width > 0 && frame.height > 0);
  }
  assert.equal(remainingEscapeHints(['?', '?', '?', '?']).length, 4);
  assert.deepEqual(remainingEscapeHints(['?', '?', '7', '?']).map(({ clueId }) => clueId), ['forest', 'meadow', 'doorway']);
  assert.deepEqual(remainingEscapeHints(['?', '3', '7', '1']).map(({ clueId }) => clueId), ['forest']);
  assert.deepEqual(remainingEscapeHints(['6', '3', '7', '1']), []);
  for (let mask = 0; mask < 16; mask++) {
    const opened = ESCAPE_CLUES.filter((_, index) => mask & (1 << index)).map(({ id }) => id);
    const remaining = remainingEscapeHints(escapeView({ opened }).digits);
    assert.equal(remaining.length, 4 - opened.length);
    for (const hint of remaining) assert.equal(opened.includes(hint.clueId), false);
  }
});
