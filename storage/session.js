import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { DEFAULT_PREFERENCES, normalizePreferences } from '../utils/preferences.mjs';

const TOKEN_KEY = 'access_token';
const REFRESH_TOKEN_KEY = 'refresh_token';
const PROFILE_KEY = 'temukampus_profile';
const PREF_KEY = 'temukampus_preferences';
const API_URL_KEY = 'temukampus_custom_api_url';
const PUSH_TOKEN_KEY = 'temukampus_expo_push_token';

/**
 * Week 3 (Local Data Security) & Week 5 (Token Authentication):
 * Token sensitif (access_token & refresh_token) HANYA disimpan melalui Expo SecureStore.
 * AsyncStorage DILARANG untuk menyimpan token, hanya digunakan untuk profil & preferensi UI.
 */
export async function saveSession(token, user, refreshToken = null) {
  if (!token || !user) throw new Error('Token atau pengguna tidak valid.');
  await SecureStore.setItemAsync(TOKEN_KEY, token);
  if (refreshToken) {
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken);
  }
  await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(user));
}

export async function saveTokens(accessToken, refreshToken = null) {
  if (accessToken) {
    await SecureStore.setItemAsync(TOKEN_KEY, accessToken);
  }
  if (refreshToken) {
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken);
  }
}

export const getToken = () => SecureStore.getItemAsync(TOKEN_KEY);
export const getRefreshToken = () => SecureStore.getItemAsync(REFRESH_TOKEN_KEY);

export async function clearSession() {
  await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
  await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY).catch(() => {});
  await AsyncStorage.removeItem(PROFILE_KEY).catch(() => {});
}

export async function hasToken() {
  const token = await getToken();
  return Boolean(token);
}

// Week 12 Task 02: persistensi preferensi UI dengan validasi dan fallback aman.
export async function savePreference(preference) {
  const normalized = normalizePreferences(preference);
  await AsyncStorage.setItem(PREF_KEY, JSON.stringify(normalized));
  return normalized;
}

export async function getPreference() {
  try {
    const result = await AsyncStorage.getItem(PREF_KEY);
    return result ? normalizePreferences(JSON.parse(result)) : { ...DEFAULT_PREFERENCES };
  } catch {
    // Data rusak tidak boleh membuat proses pemulihan sesi login ikut gagal.
    await AsyncStorage.removeItem(PREF_KEY).catch(() => {});
    return { ...DEFAULT_PREFERENCES };
  }
}

export async function saveApiUrl(url) {
  if (url) await AsyncStorage.setItem(API_URL_KEY, url.trim().replace(/\/$/, ''));
  else await AsyncStorage.removeItem(API_URL_KEY);
}

export async function getSavedApiUrl() {
  return AsyncStorage.getItem(API_URL_KEY);
}


// Week 11: Expo Push Token adalah identifier perangkat, bukan access/refresh credential.
// Token disimpan lokal agar dapat didaftarkan ulang dan dihapus dari backend saat logout.
export const savePushToken = token => AsyncStorage.setItem(PUSH_TOKEN_KEY, String(token));
export const getPushToken = () => AsyncStorage.getItem(PUSH_TOKEN_KEY);
export const clearPushToken = () => AsyncStorage.removeItem(PUSH_TOKEN_KEY);
