import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitSetlist } from '../shared/setlist.js';

test('existing songs remain regular worship songs and a response song has a separate slot', () => {
  const regular = { id: 'regular', title: '일반 테스트 곡', videoId: 'M7lc1UVf-VE' };
  const response = { id: 'response', title: '결단 테스트 곡', videoId: 'M7lc1UVf-VE', section: 'response' };
  assert.deepEqual(splitSetlist([regular]), { songs: [regular], responseSong: null });
  assert.deepEqual(splitSetlist([response, regular]), { songs: [regular], responseSong: response });
  assert.deepEqual(splitSetlist([response]), { songs: [], responseSong: response });
  assert.deepEqual(splitSetlist([]), { songs: [], responseSong: null });
});
