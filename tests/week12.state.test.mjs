import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PREFERENCES,
  getDisplayNameForUser,
  normalizePreferences,
} from '../utils/preferences.mjs';
import { getAppStateLabel, getAppStateTransition } from '../utils/appLifecycle.mjs';

test('Week 12 Task 02: default preference aman dan memiliki nilai awal', () => {
  assert.deepEqual(normalizePreferences(null), { ...DEFAULT_PREFERENCES });
  assert.equal(normalizePreferences({ compactMode: 'yes' }).compactMode, false);
});

test('Week 12 Task 02: normalisasi preferensi mempertahankan nama tampilan yang valid', () => {
  assert.deepEqual(normalizePreferences({
    compactMode: true,
    displayName: '  Hamdan  ',
    displayNameUserId: 123,
  }), {
    compactMode: true,
    displayName: 'Hamdan',
    displayNameUserId: '123',
  });
});

test('Week 12 Task 01/02: nama tampilan hanya dipakai untuk akun yang menyimpannya', () => {
  const preferences = { displayName: 'Hamdan', displayNameUserId: '123' };
  assert.equal(getDisplayNameForUser(preferences, { id: 123, name: 'Nama Server' }), 'Hamdan');
  assert.equal(getDisplayNameForUser(preferences, { id: 456, name: 'Pengguna Lain' }), 'Pengguna Lain');
  assert.equal(getDisplayNameForUser(preferences, null), 'Mahasiswa');
});

test('Week 12 Task 02: fallback aman untuk input preferensi rusak dan batas panjang displayName', () => {
  assert.deepEqual(normalizePreferences(['corrupt-array']), { ...DEFAULT_PREFERENCES });
  assert.deepEqual(normalizePreferences('invalid-string'), { ...DEFAULT_PREFERENCES });
  const longName = 'A'.repeat(80);
  const normalized = normalizePreferences({ compactMode: true, displayName: `  ${longName}  `, displayNameUserId: 7 });
  assert.equal(normalized.compactMode, true);
  assert.equal(normalized.displayName.length, 60);
  assert.equal(normalized.displayNameUserId, '7');
});

test('Week 12 Task 03: transisi background ke active memicu foreground handler', () => {
  assert.deepEqual(getAppStateTransition('background', 'active'), {
    changed: true,
    enteredForeground: true,
    enteredBackground: false,
  });
});

test('Week 12 Task 03: active ke inactive/background dikenali sebagai keluar foreground', () => {
  assert.equal(getAppStateTransition('active', 'inactive').enteredBackground, true);
  assert.equal(getAppStateTransition('active', 'background').enteredBackground, true);
});

test('Week 12 Task 03: inactive ke active juga dikenali sebagai kembali foreground', () => {
  assert.equal(getAppStateTransition('inactive', 'active').enteredForeground, true);
});

test('Week 12 Task 03: status yang sama tidak memicu event ulang', () => {
  assert.deepEqual(getAppStateTransition('active', 'active'), {
    changed: false,
    enteredForeground: false,
    enteredBackground: false,
  });
});

test('Week 12 Task 03: label AppState dapat dijelaskan saat demo', () => {
  assert.equal(getAppStateLabel('active'), 'Aktif (foreground)');
  assert.equal(getAppStateLabel('background'), 'Latar belakang (background)');
});
