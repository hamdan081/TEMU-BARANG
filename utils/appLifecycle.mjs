/**
 * Week 12 Task 03 — Handle App Lifecycle.
 * Helper murni untuk hook `useAppLifecycle` dan unit test (tanpa dependency React Native).
 *
 * Catatan: `terminated` BUKAN nilai AppState. Ketika proses aplikasi dihentikan sistem/pengguna,
 * listener ikut berhenti sehingga tidak ada event `change` yang dapat diandalkan. Pemulihan
 * setelah aplikasi dibuka ulang ditangani oleh hydration (Task 02) dan cold start notifikasi.
 */

/** Status AppState yang dilacak oleh TemuBarang. */
export const APP_STATES = Object.freeze(['active', 'inactive', 'background']);

const BACKGROUND_STATES = new Set(['inactive', 'background']);

export function isTrackedAppState(state) {
  return APP_STATES.includes(state);
}

/** Status di luar active/inactive/background (mis. `unknown`, `extension`) ditampilkan sebagai `unknown`. */
export function normalizeAppState(state) {
  return isTrackedAppState(state) ? state : 'unknown';
}

/** Pure transition helper used by the AppState hook and unit tests. */
export function getAppStateTransition(previousState, nextState) {
  const changed = isTrackedAppState(nextState) && nextState !== previousState;
  return {
    changed,
    // Hanya dianggap "kembali aktif" jika sebelumnya benar-benar berada di inactive/background.
    enteredForeground: changed && nextState === 'active' && BACKGROUND_STATES.has(previousState),
    enteredBackground: changed && previousState === 'active' && BACKGROUND_STATES.has(nextState),
  };
}

export function getAppStateLabel(state) {
  switch (state) {
    case 'active': return 'Aktif (foreground)';
    case 'inactive': return 'Tidak aktif sementara (inactive)';
    case 'background': return 'Latar belakang (background)';
    case 'unknown': return 'Belum diketahui';
    default: return state ? String(state) : 'Belum diketahui';
  }
}

/** Sama dengan aturan NetInfo pada Week 6: terhubung dan internet tidak dinyatakan unreachable. */
export function isOnlineNetworkState(networkState) {
  return Boolean(networkState?.isConnected && networkState?.isInternetReachable !== false);
}

/**
 * Keputusan sinkronisasi ketika aplikasi kembali `active`.
 * Daftar laporan hanya dimuat ulang jika pengguna login, perangkat online, dan tidak ada request berjalan.
 */
export function getForegroundRefreshDecision({ authenticated = false, online = false, loading = false } = {}) {
  if (!authenticated) return { shouldRefresh: false, reason: 'not-authenticated' };
  if (!online) return { shouldRefresh: false, reason: 'offline' };
  if (loading) return { shouldRefresh: false, reason: 'already-loading' };
  return { shouldRefresh: true, reason: 'refreshed' };
}

export function getForegroundRefreshLabel(reason) {
  switch (reason) {
    case 'refreshed': return 'Online — daftar laporan diperbarui saat aplikasi kembali aktif.';
    case 'offline': return 'Offline — pembaruan daftar laporan ditunda sampai koneksi tersedia.';
    case 'not-authenticated': return 'Belum login — daftar laporan tidak dimuat ulang.';
    case 'already-loading': return 'Daftar laporan sedang dimuat, request ganda dicegah.';
    default: return 'Belum ada sinkronisasi saat kembali ke foreground.';
  }
}

/** Format jam HH:MM:SS tanpa bergantung pada dukungan Intl di engine JavaScript. */
export function formatLifecycleTime(timestamp) {
  if (!Number.isFinite(timestamp)) return '-';
  const date = new Date(timestamp);
  const pad = value => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
