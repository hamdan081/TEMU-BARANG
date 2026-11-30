/**
 * Week 10/11 — Layanan lokasi perangkat TemuBarang.
 * Menggunakan expo-location dengan akurasi Balanced, reverse geocoding dengan
 * caching & pemanggilan on-demand agar hemat kuota dan baterai.
 */
import * as Location from 'expo-location';
import {
  createReverseGeocodeCache,
  formatGeocodedAddress,
  normalizeBatteryOptimizationConfig,
} from '../utils/locationMath';

export { formatGeocodedAddress };

const reverseGeocodeCache = createReverseGeocodeCache({
  ttlMs: 15 * 60 * 1000, // 15 menit
  maxEntries: 50,
  precision: 4, // ~11m kuantisasi koordinat agar jitter GPS tetap mengenai cache
});

export function getReverseGeocodeCacheStats() {
  return reverseGeocodeCache.stats();
}

export function clearReverseGeocodeCache() {
  reverseGeocodeCache.clear();
}

/**
 * Memeriksa apakah layanan GPS / Location Services aktif pada perangkat.
 */
export async function isLocationServiceEnabled() {
  try {
    return await Location.hasServicesEnabledAsync();
  } catch {
    return true;
  }
}

/**
 * Meminta izin akses lokasi foreground secara eksplisit.
 */
export async function requestForegroundLocationPermission() {
  return Location.requestForegroundPermissionsAsync();
}

/**
 * Mengambil koordinat GPS terkini (latitude, longitude, accuracy).
 * Dilengkapi pengecekan service GPS dan penanganan status izin.
 */
export async function getGPSCoordinates(options = {}) {
  const serviceEnabled = await isLocationServiceEnabled();
  if (!serviceEnabled) {
    throw new Error('Layanan GPS/lokasi pada perangkat tidak aktif. Mohon aktifkan GPS perangkat Anda terlebih dahulu.');
  }

  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) {
    const reason = permission.canAskAgain
      ? 'Izin lokasi belum diberikan. Izinkan TemuBarang mengakses lokasi saat aplikasi digunakan.'
      : 'Izin lokasi ditolak. Aktifkan izin lokasi TemuBarang melalui Pengaturan perangkat.';
    throw new Error(reason);
  }

  const position = await Location.getCurrentPositionAsync({
    accuracy: options.accuracy || Location.Accuracy.Balanced,
    mayShowUserSettingsDialog: true,
  });

  const { latitude, longitude, accuracy } = position.coords;
  return {
    latitude,
    longitude,
    accuracy: Number.isFinite(accuracy) ? accuracy : null,
    timestamp: position.timestamp || Date.now(),
  };
}

/**
 * Week 10/11 Task 03: Reverse Geocoding mandiri dengan caching koordinat terkuantisasi
 * dan deduplikasi request untuk menghemat kuota geocoder dan daya baterai.
 */
export async function reverseGeocodeCoordinates(coords, options = {}) {
  return reverseGeocodeCache.resolve(
    coords,
    async ({ latitude, longitude }) => {
      try {
        const results = await Location.reverseGeocodeAsync({ latitude, longitude });
        const place = results?.[0] || null;
        const address = formatGeocodedAddress(place);
        return {
          success: Boolean(address),
          latitude,
          longitude,
          address,
          place,
          warning: address ? '' : 'Alamat tidak ditemukan untuk koordinat tersebut.',
        };
      } catch (error) {
        return {
          success: false,
          latitude,
          longitude,
          address: '',
          place: null,
          warning: error?.message || 'Layanan geocoding tidak dapat memuat alamat untuk titik ini.',
        };
      }
    },
    options
  );
}

/**
 * Mengambil lokasi GPS terkini beserta alamat hasil reverse geocoding.
 */
export async function getCurrentLocationWithAddress() {
  const coords = await getGPSCoordinates();
  const { latitude, longitude, accuracy, timestamp } = coords;

  const geocodeResult = await reverseGeocodeCoordinates({ latitude, longitude });

  return {
    latitude,
    longitude,
    accuracy,
    address: geocodeResult.address,
    geocodingWarning: geocodeResult.warning,
    timestamp,
  };
}

export function getLocationAccuracyBalanced() {
  return Location.Accuracy.Balanced;
}

/**
 * Konfigurasi standar Location Battery Optimization (Week 11):
 * - Accuracy: Balanced
 * - timeInterval: minimal 4-10 detik (default 10 detik)
 * - distanceInterval: minimal 10-25 meter (default 25 meter)
 * - accuracyThreshold: filter sampel GPS > 100m
 */
export function getBatteryOptimizationConfig(overrides = {}) {
  const normalized = normalizeBatteryOptimizationConfig(overrides);
  return {
    accuracy: Location.Accuracy.Balanced,
    timeInterval: normalized.timeInterval,
    distanceInterval: normalized.distanceInterval,
    accuracyThreshold: normalized.accuracyThreshold,
  };
}
