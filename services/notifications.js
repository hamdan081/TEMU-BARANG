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
  try {
    await Notifications.setNotificationChannelAsync(TEMUBARANG_NOTIFICATION_CHANNEL, {
      name: 'Pembaruan TemuBarang',
      description: 'Informasi kecocokan dan perkembangan laporan barang.',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 150, 250],
      lightColor: '#315CFF',
      sound: 'default',
    });
  } catch {
    // Expo Go Android SDK 53+ dapat menolak setNotificationChannelAsync; abaikan agar izin & notifikasi lokal tetap berjalan.
  }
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
