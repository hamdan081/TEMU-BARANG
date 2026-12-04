import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { clearPushToken, getPushToken, savePushToken } from '../storage/session';
import {
  registerPushDevice,
  sendPushTestNotification,
  unregisterPushDevice,
} from './api';

export const TEMUBARANG_NOTIFICATION_CHANNEL = 'temubarang-updates';

export function getEasProjectId() {
  return (
    Constants?.expoConfig?.extra?.eas?.projectId ||
    Constants?.easConfig?.projectId ||
    process.env.EXPO_PUBLIC_EAS_PROJECT_ID ||
    null
  );
}

export async function ensureNotificationChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(TEMUBARANG_NOTIFICATION_CHANNEL, {
    name: 'Pembaruan TemuBarang',
    description: 'Informasi kecocokan dan perkembangan laporan barang.',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 150, 250],
    lightColor: '#315CFF',
    sound: 'default',
  });
}

function hasNotificationPermission(permission) {
  return Boolean(
    permission?.granted ||
    permission?.status === 'granted' ||
    permission?.ios?.status === Notifications.IosAuthorizationStatus?.PROVISIONAL
  );
}

/** Task 01: meminta izin (jika diminta), mengambil Expo Push Token, lalu menyimpannya ke backend. */
export async function registerForPushNotifications({ requestPermission = false } = {}) {
  if (Platform.OS === 'web' || !Device.isDevice) {
    return { status: 'physical-device-required' };
  }

  await ensureNotificationChannel();
  let permission = await Notifications.getPermissionsAsync();
  if (!hasNotificationPermission(permission) && requestPermission) {
    permission = await Notifications.requestPermissionsAsync();
  }
  if (!hasNotificationPermission(permission)) {
    return { status: 'permission-denied', canAskAgain: permission?.canAskAgain !== false };
  }

  const projectId = getEasProjectId();
  if (!projectId) return { status: 'missing-project-id' };

  const tokenResult = await Notifications.getExpoPushTokenAsync({ projectId });
  const expoPushToken = tokenResult?.data;
  if (!expoPushToken) throw new Error('Expo tidak mengembalikan Push Token perangkat.');

  // Simpan token lokal lebih dahulu agar proses registrasi dapat dicoba ulang jika jaringan putus.
  await savePushToken(expoPushToken);
  await registerPushDevice(expoPushToken, Platform.OS);
  return { status: 'registered', token: expoPushToken };
}

/** Daftarkan ulang token yang pernah disetujui tanpa menampilkan permission prompt lagi. */
export async function syncSavedPushRegistration() {
  if (Platform.OS === 'web') return { status: 'physical-device-required' };
  const expoPushToken = await getPushToken();
  if (!expoPushToken) return { status: 'not-registered' };
  const permission = await Notifications.getPermissionsAsync();
  if (!hasNotificationPermission(permission)) return { status: 'permission-denied' };
  await registerPushDevice(expoPushToken, Platform.OS);
  return { status: 'registered', token: expoPushToken };
}

export async function unregisterSavedPushRegistration() {
  const expoPushToken = await getPushToken();
  if (!expoPushToken) return { status: 'not-registered' };
  await unregisterPushDevice(expoPushToken);
  await clearPushToken();
  return { status: 'unregistered' };
}

export const sendTestPushNotification = () => sendPushTestNotification();

/* ------------------------------------------------------------------ */
/* Week 11 Task 03 — Handle Notification Response                       */
/* ------------------------------------------------------------------ */

const notificationsSupported = () => Platform.OS !== 'web';

/**
 * Atur perilaku notifikasi yang datang ketika aplikasi berada di foreground.
 * Tanpa handler ini, OS tidak menampilkan banner saat TemuBarang sedang dibuka.
 * Dipanggil sekali pada level modul App.js (sebelum komponen dirender).
 */
export function configureForegroundNotificationHandler() {
  if (!notificationsSupported()) return false;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  return true;
}

/**
 * Pasang listener notifikasi:
 * - `addNotificationReceivedListener`: notifikasi diterima saat aplikasi foreground.
 * - `addNotificationResponseReceivedListener`: pengguna mengetuk notifikasi saat aplikasi
 *   masih berjalan (foreground maupun background).
 * Mengembalikan fungsi cleanup yang memanggil `.remove()` pada kedua subscription.
 */
export function subscribeToNotificationEvents({ onReceived, onResponse } = {}) {
  if (!notificationsSupported()) return () => {};
  const receivedSubscription = Notifications.addNotificationReceivedListener(notification => {
    onReceived?.(notification);
  });
  const responseSubscription = Notifications.addNotificationResponseReceivedListener(response => {
    onResponse?.(response);
  });
  return () => {
    receivedSubscription?.remove?.();
    responseSubscription?.remove?.();
  };
}

/**
 * Cold start: ketika proses aplikasi sudah dihentikan lalu dibuka melalui tap notifikasi,
 * listener belum terpasang saat tap terjadi. Respons terakhir dibaca dengan
 * `getLastNotificationResponseAsync()`.
 */
export async function getColdStartNotificationResponse() {
  if (!notificationsSupported()) return null;
  try {
    return (await Notifications.getLastNotificationResponseAsync()) || null;
  } catch {
    return null;
  }
}

/** Hapus respons terakhir agar tidak diproses ulang ketika aplikasi dibuka berikutnya. */
export async function clearHandledNotificationResponse() {
  if (!notificationsSupported()) return;
  try {
    await Notifications.clearLastNotificationResponseAsync?.();
  } catch {
    // Tidak semua versi/platform menyediakan API ini; abaikan dengan aman.
  }
}
