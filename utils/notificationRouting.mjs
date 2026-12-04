/**
 * Week 11 Task 03 — Handle Notification Response.
 * Helper murni (tanpa dependency Expo) untuk membaca payload notifikasi dan
 * menentukan tujuan navigasi. Dipakai oleh App.js dan diuji di tests/week11.
 */

export const NOTIFICATION_TYPES = Object.freeze({
  PUSH_TEST: 'push_test',
  BARANG_MATCH: 'barang_match',
  CLAIM_UPDATE: 'claim_update',
  RETURN_COMPLETED: 'return_completed',
});

/** Tipe notifikasi yang selalu membawa `barangId` dan membuka halaman detail laporan. */
export const DETAIL_NOTIFICATION_TYPES = Object.freeze([
  NOTIFICATION_TYPES.BARANG_MATCH,
  NOTIFICATION_TYPES.CLAIM_UPDATE,
  NOTIFICATION_TYPES.RETURN_COMPLETED,
]);

/** Sumber notifikasi dipakai untuk demo foreground, background, dan cold start. */
export const NOTIFICATION_SOURCES = Object.freeze({
  FOREGROUND: 'foreground',
  BACKGROUND: 'background',
  COLD_START: 'cold-start',
});

/** Identifier aksi default Expo ketika pengguna mengetuk badan notifikasi. */
export const DEFAULT_NOTIFICATION_ACTION = 'expo.modules.notifications.actions.DEFAULT';

function toPositiveInteger(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

/**
 * Normalisasi `content.data`. Beberapa platform dapat mengirim data sebagai string JSON,
 * sehingga string juga diparsing secara aman.
 */
export function parseNotificationPayload(rawData) {
  let data = rawData;
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch { return null; }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;

  const type = typeof data.type === 'string' ? data.type.trim() : '';
  if (!type) return null;

  return {
    type,
    barangId: toPositiveInteger(data.barangId),
    relatedLostReportId: toPositiveInteger(data.relatedLostReportId),
    recipientUserId: toPositiveInteger(data.recipientUserId),
  };
}

/**
 * Tentukan tindakan untuk payload notifikasi.
 * - `wait-auth`: sesi belum siap (cold start / belum login), simpan payload dan proses setelah login.
 * - `detail`: buka halaman detail laporan `barangId`.
 * - `home`: notifikasi uji dibuka, kembali ke Beranda.
 * - `ignore`: payload tidak valid atau bukan milik akun aktif.
 */
export function resolveNotificationTarget(rawData, { currentUserId = null } = {}) {
  const payload = parseNotificationPayload(rawData);
  if (!payload) return { action: 'ignore', reason: 'invalid-payload' };

  const userId = toPositiveInteger(currentUserId);
  if (!userId) return { action: 'wait-auth', payload };

  if (payload.recipientUserId && payload.recipientUserId !== userId) {
    return { action: 'ignore', reason: 'other-recipient', payload };
  }
  if (payload.type === NOTIFICATION_TYPES.PUSH_TEST) {
    return { action: 'home', payload };
  }
  if (!DETAIL_NOTIFICATION_TYPES.includes(payload.type)) {
    return { action: 'ignore', reason: 'unsupported-type', payload };
  }
  if (!payload.barangId) {
    return { action: 'ignore', reason: 'missing-barang-id', payload };
  }
  return { action: 'detail', barangId: payload.barangId, payload };
}

/** Pesan in-app saat notifikasi diterima ketika aplikasi sedang dibuka (foreground). */
export function getForegroundNotificationMessage(rawData) {
  const payload = parseNotificationPayload(rawData);
  switch (payload?.type) {
    case NOTIFICATION_TYPES.BARANG_MATCH:
      return 'Ada kemungkinan barang cocok dengan laporan kehilanganmu. Ketuk notifikasi untuk melihat detail.';
    case NOTIFICATION_TYPES.CLAIM_UPDATE:
      return 'Barang temuanmu baru saja diklaim. Ketuk notifikasi untuk melihat detail laporan.';
    case NOTIFICATION_TYPES.RETURN_COMPLETED:
      return 'Pengembalian barang telah dikonfirmasi. Ketuk notifikasi untuk melihat detail laporan.';
    case NOTIFICATION_TYPES.PUSH_TEST:
      return 'Notifikasi uji TemuBarang diterima saat aplikasi sedang dibuka.';
    default:
      return '';
  }
}

/** Ambil `content.data` dari objek Notification maupun NotificationResponse Expo. */
export function getNotificationData(notificationOrResponse) {
  const notification = notificationOrResponse?.notification || notificationOrResponse;
  return notification?.request?.content?.data ?? null;
}

/** Kunci unik respons untuk mencegah satu tap diproses dua kali (listener + cold start). */
export function getNotificationResponseKey(response) {
  const identifier = response?.notification?.request?.identifier;
  if (!identifier) return null;
  return `${identifier}:${response?.actionIdentifier || DEFAULT_NOTIFICATION_ACTION}`;
}

/** Hanya tap pada badan notifikasi yang membuka detail; tombol aksi kustom diabaikan. */
export function isDefaultNotificationAction(response) {
  const action = response?.actionIdentifier;
  return !action || action === DEFAULT_NOTIFICATION_ACTION;
}

export function getNotificationSourceLabel(source) {
  switch (source) {
    case NOTIFICATION_SOURCES.FOREGROUND: return 'Diterima saat aplikasi terbuka (foreground)';
    case NOTIFICATION_SOURCES.BACKGROUND: return 'Diketuk saat aplikasi di latar belakang (background)';
    case NOTIFICATION_SOURCES.COLD_START: return 'Membuka aplikasi yang sebelumnya dihentikan (cold start)';
    default: return 'Belum ada notifikasi yang ditangani';
  }
}
