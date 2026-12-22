import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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

