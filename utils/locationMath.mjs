/**
 * Fungsi geometri dan kalkulasi lokasi murni untuk TemuBarang.
 * Tidak bergantung pada runtime native perangkat sehingga dapat diuji dengan Node.js.
 */
const EARTH_RADIUS_METERS = 6371000;

export function haversineDistanceMeters(from, to) {
  if (!hasValidCoordinates(from) || !hasValidCoordinates(to)) return Infinity;
  const values = [from.latitude, from.longitude, to.latitude, to.longitude].map(Number);
  if (!values.every(Number.isFinite)) return Infinity;

  const [lat1, lon1, lat2, lon2] = values;
  const toRadians = value => (value * Math.PI) / 180;
  const deltaLatitude = toRadians(lat2 - lat1);
  const deltaLongitude = toRadians(lon2 - lon1);
  const rawA =
    Math.sin(deltaLatitude / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(deltaLongitude / 2) ** 2;
  const a = Math.min(1, Math.max(0, rawA));

  return 2 * EARTH_RADIUS_METERS * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function isInsideGeofence(location, center, radiusMeters) {
  const radius = Number(radiusMeters);
  if (!Number.isFinite(radius) || radius <= 0) return false;
  return haversineDistanceMeters(location, center) <= radius;
}

export function hasValidCoordinates(value) {
  if (!value || value.latitude === null || value.latitude === undefined || value.latitude === '' ||
      value.longitude === null || value.longitude === undefined || value.longitude === '') return false;
  const latitude = Number(value.latitude);
  const longitude = Number(value.longitude);
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

export function formatCoordinate(value) {
  if (value === null || value === undefined || value === '') return '-';
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(6) : '-';
}

export function isValidAccuracy(accuracy) {
  if (accuracy === null || accuracy === undefined || accuracy === '') return false;
  const num = Number(accuracy);
  return Number.isFinite(num) && num >= 0;
}

export function isAccuracyAcceptable(accuracy, threshold = 100) {
  if (!isValidAccuracy(accuracy)) return false;
  return Number(accuracy) <= threshold;
}

export function formatAccuracy(accuracy) {
  if (!isValidAccuracy(accuracy)) return 'Tidak tersedia';
  const rounded = Math.round(Number(accuracy));
  if (rounded <= 30) return `±${rounded} meter (Sangat Baik)`;
  if (rounded <= 100) return `±${rounded} meter (Cukup)`;
  return `±${rounded} meter (Rendah)`;
}

export function getMarkerPinColor(jenisLaporan) {
  if (jenisLaporan === 'Hilang') return '#DC2626';
  if (jenisLaporan === 'Ditemukan') return '#16A34A';
  if (jenisLaporan === 'user') return '#1565C0';
  if (jenisLaporan === 'geofence') return '#7C3AED';
  return '#64748B';
}

export function calculateBoundingRegion(coordinates = [], padding = 1.25) {
  const valid = coordinates.filter(hasValidCoordinates);
  if (!valid.length) {
    return {
      latitude: -7.9666,
      longitude: 112.6326,
      latitudeDelta: 0.035,
      longitudeDelta: 0.035,
    };
  }
  if (valid.length === 1) {
    return {
      latitude: Number(valid[0].latitude),
      longitude: Number(valid[0].longitude),
      latitudeDelta: 0.012,
      longitudeDelta: 0.012,
    };
  }
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (const c of valid) {
    const lat = Number(c.latitude);
    const lng = Number(c.longitude);
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  }
  const midLat = (minLat + maxLat) / 2;
  const midLng = (minLng + maxLng) / 2;
  const latDelta = Math.max(0.008, (maxLat - minLat) * padding);
  const lngDelta = Math.max(0.008, (maxLng - minLng) * padding);

  return {
    latitude: midLat,
    longitude: midLng,
    latitudeDelta: Math.min(latDelta, 0.5),
    longitudeDelta: Math.min(lngDelta, 0.5),
  };
}

export function formatMarkerInfo(item) {
  if (!item) return null;
  const isUser = item.type === 'user';
  const isGeofence = item.type === 'geofence';
  const pinColor = isUser ? '#1565C0' : isGeofence ? '#7C3AED' : getMarkerPinColor(item.jenisLaporan);
  const title = isUser ? 'Lokasi Pengguna (Saya)' : isGeofence ? 'Pusat Area Pantauan' : (item.nama || 'Laporan Barang');
  const typeLabel = isUser
    ? 'Posisi Perangkat'
    : isGeofence
    ? 'Geofence'
    : item.jenisLaporan === 'Hilang'
    ? 'Barang Hilang'
    : 'Barang Ditemukan';
  const subtitle = isUser
    ? (item.address || 'Posisi perangkat GPS saat ini')
    : isGeofence
    ? `Radius ${item.radius || 300} meter`
    : `${typeLabel} • ${item.lokasi || ''}${item.locationPrecision === 'approximate' ? ' • lokasi perkiraan untuk privasi' : ''}`;

  return {
    title,
    typeLabel,
    subtitle,
    pinColor,
    latitude: formatCoordinate(item.latitude),
    longitude: formatCoordinate(item.longitude),
    rawLatitude: Number(item.latitude),
    rawLongitude: Number(item.longitude),
    accuracy: item.accuracy ? formatAccuracy(item.accuracy) : null,
    address: item.alamat || item.address || item.lokasi || '',
  };
}

/**
 * Week 10 Task 03: Format objek reverse geocoding menjadi alamat terstruktur dan terbaca.
 */
function joinUniqueAddressParts(parts) {
  const seen = new Set();
  return parts
    .map(value => String(value || '').trim())
    .filter(value => {
      if (!value) return false;
      const normalized = value.toLocaleLowerCase('id');
      if (seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    })
    .join(', ');
}

export function formatGeocodedAddress(place) {
  if (!place) return '';
  const rawName = typeof place.name === 'string' ? place.name.trim() : '';
  const isPlusCode = /^[A-Z0-9]{4}\+[A-Z0-9]{2,}/i.test(rawName);
  const streetLine =
    [place.street, place.streetNumber].filter(Boolean).join(' ') ||
    (rawName && !isPlusCode ? rawName : '');

  return joinUniqueAddressParts([
    streetLine,
    place.district,
    place.subregion,
    place.city,
    place.region,
    place.postalCode,
    place.country,
  ]);
}

/**
 * Week 11 Task 03: Kunci cache reverse geocoding terkuantisasi untuk menghemat kuota & baterai.
 * Presisi default 4 desimal (~11 meter) menyerap jitter GPS ringan pada titik yang sama.
 */
export function getReverseGeocodeCacheKey(coords, precision = 4) {
  if (!hasValidCoordinates(coords)) return null;
  const digits = Number.isInteger(precision) && precision >= 0 && precision <= 6 ? precision : 4;
  const normalizeZero = val => (Object.is(val, -0) || Math.abs(val) < 1e-12 ? 0 : val);
  const lat = normalizeZero(Number(Number(coords.latitude).toFixed(digits)));
  const lng = normalizeZero(Number(Number(coords.longitude).toFixed(digits)));
  return `${lat.toFixed(digits)},${lng.toFixed(digits)}`;
}

/**
 * Week 11 Task 03: Cache LRU + TTL untuk Reverse Geocoding beserta deduplikasi request bersamaan.
 */
export function createReverseGeocodeCache({
  ttlMs = 15 * 60 * 1000,
  maxEntries = 50,
  precision = 4,
  now = () => Date.now(),
} = {}) {
  const entries = new Map();
  const inFlight = new Map();
  let hits = 0;
  let misses = 0;

  const get = coords => {
    const key = getReverseGeocodeCacheKey(coords, precision);
    if (!key) return null;
    const item = entries.get(key);
    if (!item) {
      misses += 1;
      return null;
    }
    if (now() - item.cachedAt > ttlMs) {
      entries.delete(key);
      misses += 1;
      return null;
    }
    entries.delete(key);
    entries.set(key, item);
    hits += 1;
    return {
      ...item.value,
      fromCache: true,
      cacheKey: key,
    };
  };

  const set = (coords, value) => {
    const key = getReverseGeocodeCacheKey(coords, precision);
    if (!key || !value || !value.success || !value.address) return false;
    if (entries.has(key)) {
      entries.delete(key);
    } else if (entries.size >= maxEntries) {
      const oldestKey = entries.keys().next().value;
      if (oldestKey !== undefined) entries.delete(oldestKey);
    }
    entries.set(key, {
      value: { ...value },
      cachedAt: now(),
    });
    return true;
  };

  const resolve = async (coords, fetcher, options = {}) => {
    if (!hasValidCoordinates(coords)) {
      return {
        success: false,
        latitude: null,
        longitude: null,
        address: '',
        place: null,
        warning: 'Koordinat tidak valid untuk proses reverse geocoding.',
        fromCache: false,
        cacheKey: null,
      };
    }

    const key = getReverseGeocodeCacheKey(coords, precision);
    const forceRefresh = Boolean(options?.forceRefresh);

    if (!forceRefresh) {
      const cached = get(coords);
      if (cached) return cached;
      if (inFlight.has(key)) {
        const shared = await inFlight.get(key);
        return {
          ...shared,
          fromCache: Boolean(shared?.success && shared?.address),
          cacheKey: key,
        };
      }
    }

    const latitude = Number(coords.latitude);
    const longitude = Number(coords.longitude);
    const pending = (async () => {
      try {
        const result = await fetcher({ latitude, longitude });
        const normalized = {
          success: Boolean(result?.success && result?.address),
          latitude,
          longitude,
          address: result?.address || '',
          place: result?.place || null,
          warning: result?.warning || '',
          fromCache: false,
          cacheKey: key,
        };
        if (normalized.success) {
          set({ latitude, longitude }, normalized);
        }
        return normalized;
      } finally {
        inFlight.delete(key);
      }
    })();

    inFlight.set(key, pending);
    return pending;
  };

  const clear = () => {
    entries.clear();
    inFlight.clear();
    hits = 0;
    misses = 0;
  };

  const stats = () => ({
    size: entries.size,
    maxEntries,
    ttlMs,
    precision,
    hits,
    misses,
    inFlightCount: inFlight.size,
  });

  return { get, set, resolve, clear, stats };
}

/**
 * Week 11 Task 03: Nilai default pusat area kampus dan pilihan radius (150m, 300m, 500m).
 */
export const DEFAULT_CAMPUS_GEOFENCE = {
  id: 'kampus-default',
  name: 'Kampus Utama (Default)',
  description: 'Titik pusat default area pantauan kampus (-7.9467, 112.6156)',
  latitude: -7.9467,
  longitude: 112.6156,
  defaultRadius: 300,
  address: 'Area Kampus Utama, Lowokwaru, Kota Malang, Jawa Timur',
};

export const GEOFENCE_RADIUS_OPTIONS = [150, 300, 500];

/**
 * Ambang batas Hysteresis standar (8-20 meter) sesuai spesifikasi Week 11
 * untuk mencegah false alarm akibat drift sinyal GPS di perbatasan radius.
 */
export function getDefaultHysteresisMeters(radius = 300) {
  const rad = Number(radius);
  if (!Number.isFinite(rad) || rad <= 0) return 8;
  return Math.max(8, Math.min(20, Math.round(rad * 0.08)));
}

/**
 * Week 10/11 Task 03: Geofence transition detection dengan Hysteresis buffer (8-20m).
 * Hysteresis mencegah bouncing/flapping notifikasi akibat GPS jitter di perbatasan radius.
 */
export function calculateGeofenceTransition({
  wasInside = null,
  currentLocation,
  center,
  radius = 300,
  hysteresis = null,
}) {
  if (!hasValidCoordinates(currentLocation) || !hasValidCoordinates(center)) {
    return {
      nowInside: null,
      event: null,
      distance: Infinity,
      threshold: radius,
      hysteresis: 0,
    };
  }

  const rad = Number(radius);
  const distance = haversineDistanceMeters(currentLocation, center);
  const buffer = Number.isFinite(hysteresis)
    ? Math.max(0, Number(hysteresis))
    : getDefaultHysteresisMeters(rad);

  if (wasInside === null) {
    const initialInside = distance <= rad;
    return {
      nowInside: initialInside,
      event: null,
      distance,
      threshold: rad,
      hysteresis: buffer,
    };
  }

  const threshold = wasInside ? rad + buffer : Math.max(0, rad - buffer);
  const nowInside = distance <= threshold;

  let event = null;
  if (wasInside === false && nowInside === true) {
    event = 'ENTER';
  } else if (wasInside === true && nowInside === false) {
    event = 'EXIT';
  }

  return {
    nowInside,
    event,
    distance,
    threshold,
    hysteresis: buffer,
  };
}

/**
 * Preset Area Pantauan Kampus untuk TemuBarang (Week 11 Context)
 */
export const CAMPUS_PRESETS = [
  DEFAULT_CAMPUS_GEOFENCE,
  {
    id: 'rektorat',
    name: 'Rektorat & Kampus Pusat',
    description: 'Pusat layanan administrasi, rektorat, dan gedung kuliah utama',
    latitude: -7.9666,
    longitude: 112.6326,
    defaultRadius: 300,
    address: 'Jl. Veteran / Kampus Pusat, Kota Malang, Jawa Timur',
  },
  {
    id: 'perpus',
    name: 'Perpustakaan Pusat',
    description: 'Gedung perpustakaan induk, ruang baca, dan area belajar mandiri',
    latitude: -7.9655,
    longitude: 112.6311,
    defaultRadius: 150,
    address: 'Perpustakaan Pusat, Kota Malang, Jawa Timur',
  },
  {
    id: 'filkom',
    name: 'Gedung Informatika & Lab Komputer',
    description: 'Laboratorium riset, ruang praktikum komputer, dan student lounge',
    latitude: -7.9648,
    longitude: 112.6335,
    defaultRadius: 150,
    address: 'Gedung Informatika & Lab Komputer, Kota Malang, Jawa Timur',
  },
  {
    id: 'gkb',
    name: 'Gedung Kuliah Bersama (GKB)',
    description: 'Kompleks ruang kuliah umum dan auditorium kegiatan mahasiswa',
    latitude: -7.9675,
    longitude: 112.6340,
    defaultRadius: 300,
    address: 'Gedung Kuliah Bersama (GKB), Kota Malang, Jawa Timur',
  },
];

/**
 * Validasi dan normalisasi preferensi geofence dari AsyncStorage.
 */
export function parseGeofenceSettings(raw, defaults = DEFAULT_CAMPUS_GEOFENCE) {
  const fallbackCenter = {
    latitude: Number(defaults.latitude),
    longitude: Number(defaults.longitude),
  };
  const fallbackRadius = GEOFENCE_RADIUS_OPTIONS.includes(Number(defaults.defaultRadius))
    ? Number(defaults.defaultRadius)
    : 300;
  const fallback = {
    center: fallbackCenter,
    radius: fallbackRadius,
    name: defaults.name || 'Kampus Utama (Default)',
    centerAddress: defaults.address || '',
  };

  if (!raw) return fallback;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object') return fallback;

    const hasSavedCenter = hasValidCoordinates(parsed.center);
    const center = hasSavedCenter
      ? { latitude: Number(parsed.center.latitude), longitude: Number(parsed.center.longitude) }
      : fallback.center;
    const parsedRadius = Number(parsed.radius);
    const radius = GEOFENCE_RADIUS_OPTIONS.includes(parsedRadius) ? parsedRadius : fallback.radius;
    const name = typeof parsed.name === 'string' && parsed.name.trim()
      ? parsed.name.trim()
      : fallback.name;

    const matchesDefaultCenter =
      Math.abs(center.latitude - fallbackCenter.latitude) < 1e-6 &&
      Math.abs(center.longitude - fallbackCenter.longitude) < 1e-6;

    const centerAddress =
      typeof parsed.centerAddress === 'string' && parsed.centerAddress.trim()
        ? parsed.centerAddress.trim()
        : matchesDefaultCenter
        ? fallback.centerAddress
        : '';

    return { center, radius, name, centerAddress };
  } catch {
    return fallback;
  }
}

export function serializeGeofenceSettings(settings) {
  return JSON.stringify(parseGeofenceSettings(settings));
}

/**
 * Format string log peristiwa geofence untuk ditampilkan di UI
 */
export function formatGeofenceEventLog(event, timestamp = Date.now()) {
  const timeStr = new Date(timestamp).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  if (event === 'ENTER') {
    return `Memasuki Area (ENTER) • ${timeStr}`;
  }
  if (event === 'EXIT') {
    return `Keluar dari Area (EXIT) • ${timeStr}`;
  }
  return `Status Diperbarui • ${timeStr}`;
}

export const BATTERY_OPTIMIZATION_BOUNDS = {
  minTimeIntervalMs: 4000,
  maxTimeIntervalMs: 10000,
  defaultTimeIntervalMs: 10000,
  minDistanceIntervalMeters: 10,
  maxDistanceIntervalMeters: 25,
  defaultDistanceIntervalMeters: 25,
  defaultAccuracyThresholdMeters: 100,
  hysteresisMinMeters: 8,
  hysteresisMaxMeters: 20,
};

export function normalizeBatteryOptimizationConfig(overrides = {}) {
  const rawTime = Number(overrides.timeInterval);
  const timeInterval = Number.isFinite(rawTime)
    ? Math.max(BATTERY_OPTIMIZATION_BOUNDS.minTimeIntervalMs, rawTime)
    : BATTERY_OPTIMIZATION_BOUNDS.defaultTimeIntervalMs;

  const rawDist = Number(overrides.distanceInterval);
  const distanceInterval = Number.isFinite(rawDist)
    ? Math.max(BATTERY_OPTIMIZATION_BOUNDS.minDistanceIntervalMeters, rawDist)
    : BATTERY_OPTIMIZATION_BOUNDS.defaultDistanceIntervalMeters;

  const rawThreshold = Number(overrides.accuracyThreshold);
  const accuracyThreshold = Number.isFinite(rawThreshold) && rawThreshold > 0
    ? rawThreshold
    : BATTERY_OPTIMIZATION_BOUNDS.defaultAccuracyThresholdMeters;

  return {
    accuracyMode: 'Balanced',
    timeInterval,
    distanceInterval,
    accuracyThreshold,
  };
}

/**
 * Parameter standar Location Battery Optimization untuk pengujian
 */
export function getBatteryOptimizationSettings() {
  return {
    accuracyMode: 'Balanced',
    timeIntervalMs: BATTERY_OPTIMIZATION_BOUNDS.defaultTimeIntervalMs,
    distanceIntervalMeters: BATTERY_OPTIMIZATION_BOUNDS.defaultDistanceIntervalMeters,
    maxLowAccuracyFilterMeters: BATTERY_OPTIMIZATION_BOUNDS.defaultAccuracyThresholdMeters,
    hysteresisMinMeters: BATTERY_OPTIMIZATION_BOUNDS.hysteresisMinMeters,
    hysteresisMaxMeters: BATTERY_OPTIMIZATION_BOUNDS.hysteresisMaxMeters,
  };
}

export const LOCATION_ERROR_CODES = {
  SERVICES_DISABLED: 'LOCATION_SERVICES_DISABLED',
  PERMISSION_DENIED_CAN_ASK: 'PERMISSION_DENIED_CAN_ASK',
  PERMISSION_DENIED_PERMANENT: 'PERMISSION_DENIED_PERMANENT',
  POSITION_UNAVAILABLE: 'POSITION_UNAVAILABLE',
};

const LOCATION_FALLBACK_CONFIG = {
  [LOCATION_ERROR_CODES.SERVICES_DISABLED]: {
    canOpenSettings: true,
    fallbackHint: 'Aktifkan layanan GPS perangkat melalui Pengaturan, atau isi lokasi secara manual / pilih titik pada peta.',
  },
  [LOCATION_ERROR_CODES.PERMISSION_DENIED_CAN_ASK]: {
    canOpenSettings: false,
    fallbackHint: 'Tekan tombol GPS lagi untuk mengizinkan akses lokasi, atau gunakan input lokasi manual / pilih titik di peta.',
  },
  [LOCATION_ERROR_CODES.PERMISSION_DENIED_PERMANENT]: {
    canOpenSettings: true,
    fallbackHint: 'Buka Pengaturan aplikasi untuk mengizinkan lokasi, atau pilih titik lokasi secara manual di peta.',
  },
  [LOCATION_ERROR_CODES.POSITION_UNAVAILABLE]: {
    canOpenSettings: false,
    fallbackHint: 'Pastikan sinyal GPS tersedia di area terbuka, atau pilih titik lokasi secara manual di peta.',
  },
};

/**
 * Klasifikasikan hasil Location.requestForegroundPermissionsAsync() secara seragam.
 */
export function classifyLocationPermission(permission) {
  const granted = Boolean(permission?.granted || permission?.status === 'granted');
  if (granted) {
    return {
      granted: true,
      canAskAgain: permission?.canAskAgain !== false,
      status: permission?.status || 'granted',
      code: null,
      needsSettings: false,
      message: '',
    };
  }

  const canAskAgain = permission?.canAskAgain !== false;
  return {
    granted: false,
    canAskAgain,
    status: permission?.status || 'denied',
    code: canAskAgain
      ? LOCATION_ERROR_CODES.PERMISSION_DENIED_CAN_ASK
      : LOCATION_ERROR_CODES.PERMISSION_DENIED_PERMANENT,
    needsSettings: !canAskAgain,
    message: canAskAgain
      ? 'Izin lokasi belum diberikan. Izinkan TemuBarang mengakses lokasi saat aplikasi digunakan.'
      : 'Izin lokasi ditolak permanen. Aktifkan izin lokasi TemuBarang melalui Pengaturan perangkat.',
  };
}

/**
 * Normalisasi objek posisi dari Location.getCurrentPositionAsync() tanpa nilai hardcode.
 */
export function normalizeGpsPosition(position) {
  const coords = position?.coords;
  if (!hasValidCoordinates(coords)) return null;

  const latitude = Number(coords.latitude);
  const longitude = Number(coords.longitude);
  const rawAccuracy = coords.accuracy;
  const accuracy = isValidAccuracy(rawAccuracy) ? Number(rawAccuracy) : null;
  const timestamp = Number.isFinite(Number(position?.timestamp)) && Number(position.timestamp) > 0
    ? Number(position.timestamp)
    : Date.now();

  return {
    latitude,
    longitude,
    accuracy,
    timestamp,
  };
}

/**
 * Bangun pesan fallback ramah pengguna ketika akses GPS ditolak atau gagal.
 */
export function buildLocationErrorFallback(error) {
  const code = error?.code || null;
  const config = LOCATION_FALLBACK_CONFIG[code] || {
    canOpenSettings: false,
    fallbackHint: 'Anda tetap dapat mengetik lokasi secara manual atau memilih titik pada peta.',
  };
  const message = typeof error?.message === 'string' && error.message.trim()
    ? error.message.trim()
    : 'Lokasi perangkat tidak dapat diambil.';

  return {
    code,
    message,
    canOpenSettings: Boolean(config.canOpenSettings),
    fallbackHint: config.fallbackHint,
    isPermissionDenied:
      code === LOCATION_ERROR_CODES.PERMISSION_DENIED_CAN_ASK ||
      code === LOCATION_ERROR_CODES.PERMISSION_DENIED_PERMANENT,
  };
}
