import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  DEFAULT_NOTIFICATION_ACTION,
  NOTIFICATION_SOURCES,
  getForegroundNotificationMessage,
  getNotificationData,
  getNotificationResponseKey,
  getNotificationSourceLabel,
  isDefaultNotificationAction,
  parseNotificationPayload,
  resolveNotificationTarget,
} from '../utils/notificationRouting.mjs';

const require = createRequire(import.meta.url);
const { createApp } = require('../server/server.js');

const TOKEN_A = 'ExponentPushToken[week11-device-token-a]';
const TOKEN_B = 'ExpoPushToken[week11-device-token-b]';

async function setupServer(pushSender = async messages => ({ data: messages.map(() => ({ status: 'ok', id: 'mock-ticket' })) })) {
  const dir = mkdtempSync(join(tmpdir(), 'temubarang-week11-'));
  const server = createApp({ dataDir: dir, secret: 'week11-test-secret-only', pushSender });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const call = async (path, method = 'GET', body, token) => {
    const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(`${baseUrl}${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };
  const login = await call('/auth/login', 'POST', { email: 'demo@kampus.ac.id', password: 'Demo123!' });
  assert.equal(login.status, 200);
  return { dir, server, call, token: login.body.access_token, close: async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(dir, { recursive: true, force: true });
  } };
}

test('Week 11 Task 01 — Push Token wajib valid dan endpoint registrasi dilindungi autentikasi', async () => {
  const ctx = await setupServer();
  try {
    assert.equal((await ctx.call('/push/register', 'POST', { expoPushToken: TOKEN_A, platform: 'android' })).status, 401);
    assert.equal((await ctx.call('/push/register', 'POST', { expoPushToken: 'token-palsu', platform: 'android' }, ctx.token)).status, 400);
    assert.equal((await ctx.call('/push/register', 'POST', { expoPushToken: TOKEN_A, platform: 'web' }, ctx.token)).status, 400);
    const registered = await ctx.call('/push/register', 'POST', { expoPushToken: TOKEN_A, platform: 'android' }, ctx.token);
    assert.equal(registered.status, 200);
    assert.equal(registered.body.registered, true);
    const status = await ctx.call('/push/status', 'GET', undefined, ctx.token);
    assert.deepEqual(status.body, { enabled: true, registeredDevices: 1 });
  } finally { await ctx.close(); }
});

test('Week 11 Task 01 — Registrasi token bersifat idempotent dan hanya menyimpan satu token per perangkat', async () => {
  const ctx = await setupServer();
  try {
    const payload = { expoPushToken: TOKEN_A, platform: 'android' };
    assert.equal((await ctx.call('/push/register', 'POST', payload, ctx.token)).status, 200);
    assert.equal((await ctx.call('/push/register', 'POST', payload, ctx.token)).status, 200);
    const database = JSON.parse(readFileSync(join(ctx.dir, 'database.json'), 'utf8'));
    assert.equal(database.pushTokens.length, 1);
    assert.equal(database.pushTokens[0].token, TOKEN_A);
  } finally { await ctx.close(); }
});

test('Week 11 Task 02 — Backend mengirim notifikasi uji hanya ke perangkat akun aktif', async () => {
  const sentBatches = [];
  const ctx = await setupServer(async messages => {
    sentBatches.push(messages);
    return { data: messages.map(() => ({ status: 'ok', id: 'mock-ticket' })) };
  });
  try {
    const noDevice = await ctx.call('/push/test', 'POST', {}, ctx.token);
    assert.equal(noDevice.status, 409);
    await ctx.call('/push/register', 'POST', { expoPushToken: TOKEN_A, platform: 'android' }, ctx.token);
    await ctx.call('/push/register', 'POST', { expoPushToken: TOKEN_B, platform: 'ios' }, ctx.token);
    const result = await ctx.call('/push/test', 'POST', {}, ctx.token);
    assert.equal(result.status, 200);
    assert.equal(result.body.registeredDevices, 2);
    assert.equal(result.body.sent, 2);
    assert.equal(sentBatches.length, 1);
    assert.deepEqual(sentBatches[0].map(message => message.to).sort(), [TOKEN_A, TOKEN_B].sort());
    assert.equal(sentBatches[0][0].data.type, 'push_test');
    assert.equal(sentBatches[0][0].data.recipientUserId, 1);
  } finally { await ctx.close(); }
});

test('Week 11 Task 02 — Laporan temuan yang mirip memicu notifikasi ke pemilik laporan kehilangan', async () => {
  const sentBatches = [];
  const ctx = await setupServer(async messages => {
    sentBatches.push(messages);
    return { data: messages.map(() => ({ status: 'ok', id: 'mock-match-ticket' })) };
  });
  try {
    await ctx.call('/push/register', 'POST', { expoPushToken: TOKEN_A, platform: 'android' }, ctx.token);
    const lost = await ctx.call('/barang', 'POST', {
      nama: 'Dompet kulit hitam', kategori: 'Aksesoris',
      deskripsi: 'Dompet kulit hitam dengan kartu mahasiswa di dalamnya',
      lokasi: 'Perpustakaan Kampus', jenisLaporan: 'Hilang', verificationSecret: 'jahitan merah',
    }, ctx.token);
    assert.equal(lost.status, 201);
    const registerFoundOwner = await ctx.call('/auth/register', 'POST', {
      name: 'Pemilik Barang Temuan', email: 'pemilik.temuan@kampus.ac.id', password: 'PasswordTemuan123!',
    });
    assert.equal(registerFoundOwner.status, 201);
    const loginFoundOwner = await ctx.call('/auth/login', 'POST', {
      email: 'pemilik.temuan@kampus.ac.id', password: 'PasswordTemuan123!',
    });
    assert.equal(loginFoundOwner.status, 200);
    const found = await ctx.call('/barang', 'POST', {
      nama: 'Dompet kulit hitam', kategori: 'Aksesoris',
      deskripsi: 'Dompet hitam berbahan kulit ditemukan dengan kartu di dalamnya',
      lokasi: 'Perpustakaan Kampus', jenisLaporan: 'Ditemukan',
    }, loginFoundOwner.body.access_token);
    assert.equal(found.status, 201);
    // Push match diproses secara asynchronous agar pembuatan laporan tidak menunggu layanan eksternal.
    await new Promise(resolve => setTimeout(resolve, 80));
    assert.ok(sentBatches.length >= 1);
    const matchMessage = sentBatches.flat().find(message => message.data?.type === 'barang_match');
    assert.ok(matchMessage, 'Laporan temuan yang cocok harus menghasilkan push notification');
    assert.equal(matchMessage.data.barangId, found.body.data.id);
    assert.equal(matchMessage.data.relatedLostReportId, lost.body.data.id);
    assert.equal(matchMessage.data.recipientUserId, 1);
  } finally { await ctx.close(); }
});

test('Week 11 Task 03 — Payload respons notifikasi menyediakan ID laporan dan registrasi perangkat dapat dihapus', async () => {
  const ctx = await setupServer();
  try {
    await ctx.call('/push/register', 'POST', { expoPushToken: TOKEN_A, platform: 'android' }, ctx.token);
    const unregistered = await ctx.call('/push/unregister', 'POST', { expoPushToken: TOKEN_A }, ctx.token);
    assert.equal(unregistered.status, 200);
    const status = await ctx.call('/push/status', 'GET', undefined, ctx.token);
    assert.deepEqual(status.body, { enabled: false, registeredDevices: 0 });
  } finally { await ctx.close(); }
});
test('Week 11 Task 02 — Notifikasi uji dibatasi maksimal tiga kali per menit per akun', async () => {
  let sendCount = 0;
  const ctx = await setupServer(async messages => {
    sendCount += 1;
    return { data: messages.map(() => ({ status: 'ok', id: `ticket-${sendCount}` })) };
  });
  try {
    await ctx.call('/push/register', 'POST', { expoPushToken: TOKEN_A, platform: 'android' }, ctx.token);
    assert.equal((await ctx.call('/push/test', 'POST', {}, ctx.token)).status, 200);
    assert.equal((await ctx.call('/push/test', 'POST', {}, ctx.token)).status, 200);
    assert.equal((await ctx.call('/push/test', 'POST', {}, ctx.token)).status, 200);
    const limited = await ctx.call('/push/test', 'POST', {}, ctx.token);
    assert.equal(limited.status, 429);
    assert.equal(sendCount, 3);
  } finally { await ctx.close(); }
});

test('Week 11 — Logout menghapus registrasi token perangkat aktif tanpa menghapus registrasi perangkat lain', async () => {
  const ctx = await setupServer();
  try {
    await ctx.call('/push/register', 'POST', { expoPushToken: TOKEN_A, platform: 'android' }, ctx.token);
    await ctx.call('/push/register', 'POST', { expoPushToken: TOKEN_B, platform: 'ios' }, ctx.token);
    const logout = await ctx.call('/auth/logout', 'POST', { expoPushToken: TOKEN_A }, ctx.token);
    assert.equal(logout.status, 200);
    const database = JSON.parse(readFileSync(join(ctx.dir, 'database.json'), 'utf8'));
    assert.deepEqual(database.pushTokens.map(entry => entry.token), [TOKEN_B]);
  } finally { await ctx.close(); }
});

test('Week 11 Task 02 — Notifikasi uji terisolasi per akun dan token DeviceNotRegistered dihapus otomatis', async () => {
  const sentBatches = [];
  const ctx = await setupServer(async messages => {
    sentBatches.push(messages);
    return {
      data: messages.map(msg => (
        msg.to === TOKEN_B
          ? { status: 'error', details: { error: 'DeviceNotRegistered' } }
          : { status: 'ok', id: 'mock-ticket-ok' }
      )),
    };
  });
  try {
    await ctx.call('/push/register', 'POST', { expoPushToken: TOKEN_A, platform: 'android' }, ctx.token);
    await ctx.call('/push/register', 'POST', { expoPushToken: TOKEN_B, platform: 'ios' }, ctx.token);

    const regOther = await ctx.call('/auth/register', 'POST', {
      name: 'Akun Kedua', email: 'akun.kedua@kampus.ac.id', password: 'PasswordKedua123!',
    });
    assert.equal(regOther.status, 201);
    const loginOther = await ctx.call('/auth/login', 'POST', {
      email: 'akun.kedua@kampus.ac.id', password: 'PasswordKedua123!',
    });
    assert.equal(loginOther.status, 200);

    // Akun kedua tidak boleh mengirim notifikasi uji ke perangkat Akun pertama.
    const otherTest = await ctx.call('/push/test', 'POST', {}, loginOther.body.access_token);
    assert.equal(otherTest.status, 409);

    // Akun pertama mengirim uji notifikasi; TOKEN_B mengembalikan DeviceNotRegistered dan harus dihapus.
    const ownerTest = await ctx.call('/push/test', 'POST', {}, ctx.token);
    assert.equal(ownerTest.status, 200);
    assert.equal(ownerTest.body.sent, 1);
    assert.equal(sentBatches.length, 1);

    const database = JSON.parse(readFileSync(join(ctx.dir, 'database.json'), 'utf8'));
    assert.deepEqual(database.pushTokens.map(entry => entry.token), [TOKEN_A]);
  } finally { await ctx.close(); }
});

test('Week 11 Task 02 — Klaim barang dan konfirmasi pengembalian memicu notifikasi asynchronous', async () => {
  const sentBatches = [];
  const ctx = await setupServer(async messages => {
    sentBatches.push(messages);
    return { data: messages.map(() => ({ status: 'ok', id: 'mock-flow-ticket' })) };
  });
  try {
    const lost = await ctx.call('/barang', 'POST', {
      nama: 'Kunci Motor Honda', kategori: 'Kunci',
      deskripsi: 'Kunci motor dengan gantungan biru',
      lokasi: 'Parkiran Teknik', jenisLaporan: 'Hilang', verificationSecret: 'gantungan biru',
    }, ctx.token);
    assert.equal(lost.status, 201);

    const regFinder = await ctx.call('/auth/register', 'POST', {
      name: 'Penemu Barang', email: 'penemu@kampus.ac.id', password: 'PasswordPenemu123!',
    });
    assert.equal(regFinder.status, 201);
    const loginFinder = await ctx.call('/auth/login', 'POST', {
      email: 'penemu@kampus.ac.id', password: 'PasswordPenemu123!',
    });
    assert.equal(loginFinder.status, 200);

    await ctx.call('/push/register', 'POST', { expoPushToken: TOKEN_B, platform: 'android' }, loginFinder.body.access_token);
    const found = await ctx.call('/barang', 'POST', {
      nama: 'Kunci Motor Honda', kategori: 'Kunci',
      deskripsi: 'Ditemukan kunci motor di parkiran teknik',
      lokasi: 'Parkiran Teknik', jenisLaporan: 'Ditemukan',
    }, loginFinder.body.access_token);
    assert.equal(found.status, 201);

    const claim = await ctx.call(`/barang/${found.body.data.id}/claim`, 'POST', {
      lostReportId: lost.body.data.id,
      jawaban: 'gantungan biru',
    }, ctx.token);
    assert.equal(claim.status, 200);

    const returned = await ctx.call(`/barang/${lost.body.data.id}/status`, 'PATCH', {}, ctx.token);
    assert.equal(returned.status, 200);

    await new Promise(resolve => setTimeout(resolve, 80));
    const allMessages = sentBatches.flat();
    const claimMsg = allMessages.find(m => m.data?.type === 'claim_update');
    const returnMsg = allMessages.find(m => m.data?.type === 'return_completed');
    assert.ok(claimMsg, 'Klaim barang harus memicu notifikasi claim_update');
    assert.equal(claimMsg.to, TOKEN_B);
    assert.ok(returnMsg, 'Konfirmasi pengembalian harus memicu notifikasi return_completed');
    assert.equal(returnMsg.to, TOKEN_B);
  } finally { await ctx.close(); }
});


// ------------------------------------------------------------------
// Week 11 Task 03 — Handle Notification Response (helper routing murni)
// ------------------------------------------------------------------

function buildResponse(data, { identifier = 'notif-1', actionIdentifier = DEFAULT_NOTIFICATION_ACTION } = {}) {
  return { actionIdentifier, notification: { request: { identifier, content: { data } } } };
}

test('Week 11 Task 03 — Payload type dan barangId dibaca dan dinormalisasi', () => {
  assert.deepEqual(parseNotificationPayload({ type: 'barang_match', barangId: '12', relatedLostReportId: 3, recipientUserId: 1 }), {
    type: 'barang_match', barangId: 12, relatedLostReportId: 3, recipientUserId: 1,
  });
  // Beberapa platform mengirim data sebagai string JSON.
  assert.equal(parseNotificationPayload('{"type":"claim_update","barangId":7}').barangId, 7);
  assert.equal(parseNotificationPayload(null), null);
  assert.equal(parseNotificationPayload('bukan-json'), null);
  assert.equal(parseNotificationPayload({ barangId: 4 }), null);
  assert.equal(parseNotificationPayload({ type: 'barang_match', barangId: -1 }).barangId, null);
});

test('Week 11 Task 03 — Notifikasi laporan diarahkan ke halaman detail barang yang sesuai', () => {
  for (const type of ['barang_match', 'claim_update', 'return_completed']) {
    const target = resolveNotificationTarget({ type, barangId: 42, recipientUserId: 1 }, { currentUserId: 1 });
    assert.equal(target.action, 'detail');
    assert.equal(target.barangId, 42);
  }
  assert.equal(resolveNotificationTarget({ type: 'push_test', recipientUserId: 1 }, { currentUserId: 1 }).action, 'home');
});

test('Week 11 Task 03 — Cold start sebelum sesi pulih menunda navigasi sampai login', () => {
  const target = resolveNotificationTarget({ type: 'barang_match', barangId: 9 }, { currentUserId: null });
  assert.equal(target.action, 'wait-auth');
  assert.equal(target.payload.barangId, 9);
});

test('Week 11 Task 03 — Payload tidak valid atau milik akun lain diabaikan', () => {
  assert.equal(resolveNotificationTarget({ type: 'barang_match', barangId: 5, recipientUserId: 2 }, { currentUserId: 1 }).reason, 'other-recipient');
  assert.equal(resolveNotificationTarget({ type: 'barang_match' }, { currentUserId: 1 }).reason, 'missing-barang-id');
  assert.equal(resolveNotificationTarget({ type: 'promo', barangId: 5 }, { currentUserId: 1 }).reason, 'unsupported-type');
  assert.equal(resolveNotificationTarget(undefined, { currentUserId: 1 }).reason, 'invalid-payload');
});

test('Week 11 Task 03 — Data diambil dari Notification maupun NotificationResponse', () => {
  const data = { type: 'barang_match', barangId: 3 };
  const response = buildResponse(data);
  assert.deepEqual(getNotificationData(response), data);
  assert.deepEqual(getNotificationData(response.notification), data);
  assert.equal(getNotificationData(null), null);
});

test('Week 11 Task 03 — Respons yang sama dari listener dan cold start hanya diproses sekali', () => {
  const fromListener = buildResponse({ type: 'barang_match', barangId: 3 }, { identifier: 'abc' });
  const fromColdStart = buildResponse({ type: 'barang_match', barangId: 3 }, { identifier: 'abc' });
  assert.equal(getNotificationResponseKey(fromListener), getNotificationResponseKey(fromColdStart));
  assert.notEqual(getNotificationResponseKey(fromListener), getNotificationResponseKey(buildResponse({}, { identifier: 'xyz' })));
  assert.equal(getNotificationResponseKey({}), null);
});

test('Week 11 Task 03 — Hanya tap utama notifikasi yang membuka detail', () => {
  assert.equal(isDefaultNotificationAction(buildResponse({})), true);
  assert.equal(isDefaultNotificationAction({ notification: {} }), true);
  assert.equal(isDefaultNotificationAction(buildResponse({}, { actionIdentifier: 'expo.modules.notifications.actions.DISMISS' })), false);
});

test('Week 11 Task 03 — Pesan foreground dan label sumber notifikasi untuk demo', () => {
  assert.match(getForegroundNotificationMessage({ type: 'barang_match' }), /cocok/);
  assert.match(getForegroundNotificationMessage({ type: 'claim_update' }), /diklaim/);
  assert.match(getForegroundNotificationMessage({ type: 'return_completed' }), /Pengembalian/);
  assert.equal(getForegroundNotificationMessage({ type: 'lainnya' }), '');
  assert.match(getNotificationSourceLabel(NOTIFICATION_SOURCES.FOREGROUND), /foreground/);
  assert.match(getNotificationSourceLabel(NOTIFICATION_SOURCES.BACKGROUND), /background/);
  assert.match(getNotificationSourceLabel(NOTIFICATION_SOURCES.COLD_START), /cold start/);
});

test('Week 11 Task 03 — Payload push dari backend dapat langsung dirutekan ke detail laporan', async () => {
  const sentBatches = [];
  const ctx = await setupServer(async messages => {
    sentBatches.push(messages);
    return { data: messages.map(() => ({ status: 'ok', id: 'mock-route-ticket' })) };
  });
  try {
    await ctx.call('/push/register', 'POST', { expoPushToken: TOKEN_A, platform: 'android' }, ctx.token);
    await ctx.call('/barang', 'POST', {
      nama: 'Laptop abu-abu', kategori: 'Elektronik',
      deskripsi: 'Laptop abu-abu dengan stiker kampus', lokasi: 'Gedung Rektorat',
      jenisLaporan: 'Hilang', verificationSecret: 'stiker kampus',
    }, ctx.token);
    await ctx.call('/auth/register', 'POST', { name: 'Penemu Laptop', email: 'penemu.laptop@kampus.ac.id', password: 'PasswordLaptop123!' });
    const finder = await ctx.call('/auth/login', 'POST', { email: 'penemu.laptop@kampus.ac.id', password: 'PasswordLaptop123!' });
    const found = await ctx.call('/barang', 'POST', {
      nama: 'Laptop abu-abu', kategori: 'Elektronik',
      deskripsi: 'Ditemukan laptop abu-abu dengan stiker kampus', lokasi: 'Gedung Rektorat',
      jenisLaporan: 'Ditemukan',
    }, finder.body.access_token);
    await new Promise(resolve => setTimeout(resolve, 80));
    const matchMessage = sentBatches.flat().find(message => message.data?.type === 'barang_match');
    assert.ok(matchMessage);
    const response = buildResponse(matchMessage.data, { identifier: 'server-match' });
    const target = resolveNotificationTarget(getNotificationData(response), { currentUserId: 1 });
    assert.equal(target.action, 'detail');
    assert.equal(target.barangId, found.body.data.id);
  } finally { await ctx.close(); }
});
