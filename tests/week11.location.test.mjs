import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BATTERY_OPTIMIZATION_BOUNDS,
  CAMPUS_PRESETS,
  DEFAULT_CAMPUS_GEOFENCE,
  GEOFENCE_RADIUS_OPTIONS,
  LOCATION_ERROR_CODES,
  buildLocationErrorFallback,
  calculateGeofenceTransition,
  classifyLocationPermission,
  createReverseGeocodeCache,
  formatAccuracy,
  formatCoordinate,
  formatGeocodedAddress,
  getBatteryOptimizationSettings,
  getDefaultHysteresisMeters,
  getReverseGeocodeCacheKey,
  haversineDistanceMeters,
  normalizeBatteryOptimizationConfig,
  normalizeGpsPosition,
  parseGeofenceSettings,
  serializeGeofenceSettings,
} from '../utils/locationMath.mjs';

test('Week 11 Task 01 — Klasifikasi izin lokasi foreground dan fallback penolakan izin', () => {
  const granted = classifyLocationPermission({ granted: true, canAskAgain: true, status: 'granted' });
  assert.equal(granted.granted, true);
  assert.equal(granted.code, null);
  assert.equal(granted.needsSettings, false);

  const deniedCanAsk = classifyLocationPermission({ granted: false, canAskAgain: true, status: 'denied' });
  assert.equal(deniedCanAsk.granted, false);
  assert.equal(deniedCanAsk.code, LOCATION_ERROR_CODES.PERMISSION_DENIED_CAN_ASK);
  assert.equal(deniedCanAsk.needsSettings, false);
  const fallbackCanAsk = buildLocationErrorFallback(deniedCanAsk);
  assert.equal(fallbackCanAsk.isPermissionDenied, true);
  assert.equal(fallbackCanAsk.canOpenSettings, false);
  assert.ok(fallbackCanAsk.fallbackHint.length > 0);

  const deniedPermanent = classifyLocationPermission({ granted: false, canAskAgain: false, status: 'denied' });
  assert.equal(deniedPermanent.granted, false);
  assert.equal(deniedPermanent.code, LOCATION_ERROR_CODES.PERMISSION_DENIED_PERMANENT);
  assert.equal(deniedPermanent.needsSettings, true);
  const fallbackPermanent = buildLocationErrorFallback(deniedPermanent);
  assert.equal(fallbackPermanent.isPermissionDenied, true);
  assert.equal(fallbackPermanent.canOpenSettings, true);

  const gpsDisabled = buildLocationErrorFallback({
    code: LOCATION_ERROR_CODES.SERVICES_DISABLED,
    message: 'Layanan GPS nonaktif',
  });
  assert.equal(gpsDisabled.isPermissionDenied, false);
  assert.equal(gpsDisabled.canOpenSettings, true);
});

test('Week 11 Task 01 — Normalisasi posisi GPS perangkat dan format presisi koordinat', () => {
  const validPosition = normalizeGpsPosition({
    coords: {
      latitude: -7.94671234,
      longitude: 112.61567891,
      accuracy: 14.6,
    },
    timestamp: 1796090554000,
  });
  assert.deepEqual(validPosition, {
    latitude: -7.94671234,
    longitude: 112.61567891,
    accuracy: 14.6,
    timestamp: 1796090554000,
  });
  assert.equal(formatCoordinate(validPosition.latitude), '-7.946712');
  assert.equal(formatCoordinate(validPosition.longitude), '112.615679');
  assert.equal(formatAccuracy(validPosition.accuracy), '±15 meter (Sangat Baik)');

  const invalidAccuracy = normalizeGpsPosition({
    coords: { latitude: -7.95, longitude: 112.61, accuracy: -5 },
    timestamp: 1796090554000,
  });
  assert.equal(invalidAccuracy.accuracy, null);
  assert.equal(formatAccuracy(invalidAccuracy.accuracy), 'Tidak tersedia');

  assert.equal(normalizeGpsPosition(null), null);
  assert.equal(normalizeGpsPosition({ coords: { latitude: 120, longitude: 112.61 } }), null);
});

test('Week 11 Task 03 — Default kampus geofence (-7.9467, 112.6156) dan pilihan radius 150/300/500m', () => {
  assert.equal(DEFAULT_CAMPUS_GEOFENCE.latitude, -7.9467);
  assert.equal(DEFAULT_CAMPUS_GEOFENCE.longitude, 112.6156);
  assert.equal(DEFAULT_CAMPUS_GEOFENCE.defaultRadius, 300);
  assert.deepEqual(GEOFENCE_RADIUS_OPTIONS, [150, 300, 500]);
  assert.equal(CAMPUS_PRESETS[0].latitude, -7.9467);
  assert.equal(CAMPUS_PRESETS[0].longitude, 112.6156);
});

test('Week 11 Task 03 — Reverse Geocoding formatting jalan, distrik, kota, dan fallback name', () => {
  const withStreet = formatGeocodedAddress({
    street: 'Jl. Soekarno Hatta',
    streetNumber: '9',
    district: 'Lowokwaru',
    city: 'Kota Malang',
    region: 'Jawa Timur',
  });
  assert.equal(withStreet, 'Jl. Soekarno Hatta 9, Lowokwaru, Kota Malang, Jawa Timur');

  const withNameFallback = formatGeocodedAddress({
    name: 'Politeknik Negeri Malang',
    district: 'Jatimulyo',
    city: 'Kota Malang',
  });
  assert.equal(withNameFallback, 'Politeknik Negeri Malang, Jatimulyo, Kota Malang');

  const ignorePlusCode = formatGeocodedAddress({
    name: '3J38+87C',
    district: 'Lowokwaru',
    city: 'Kota Malang',
  });
  assert.equal(ignorePlusCode, 'Lowokwaru, Kota Malang');
});

test('Week 11 Task 03 — Reverse Geocoding cache menghemat kuota, deduplikasi in-flight, TTL, dan LRU', async () => {
  assert.equal(getReverseGeocodeCacheKey({ latitude: -7.94671, longitude: 112.61561 }), '-7.9467,112.6156');
  assert.equal(getReverseGeocodeCacheKey({ latitude: -0.00001, longitude: 0.00001 }), '0.0000,0.0000');
  assert.equal(getReverseGeocodeCacheKey({ latitude: 95, longitude: 112 }), null);

  let currentTime = 1_000_000;
  let fetchCalls = 0;
  const cache = createReverseGeocodeCache({
    ttlMs: 10_000,
    maxEntries: 2,
    precision: 4,
    now: () => currentTime,
  });

  const mockFetcher = async ({ latitude, longitude }) => {
    fetchCalls += 1;
    await new Promise(resolve => setTimeout(resolve, 10));
    return {
      success: true,
      latitude,
      longitude,
      address: `Jl. Kampus (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`,
      place: { street: 'Jl. Kampus', district: 'Lowokwaru', city: 'Kota Malang' },
      warning: '',
    };
  };

  // Dua request paralel pada titik yang sama harus ter-deduplikasi menjadi 1 pemanggilan geocoder
  const [first, concurrent] = await Promise.all([
    cache.resolve({ latitude: -7.94671, longitude: 112.61561 }, mockFetcher),
    cache.resolve({ latitude: -7.94672, longitude: 112.61562 }, mockFetcher),
  ]);
  assert.equal(fetchCalls, 1);
  assert.equal(first.success, true);
  assert.equal(first.fromCache, false);
  assert.equal(concurrent.success, true);
  assert.equal(concurrent.fromCache, true);

  // Pemanggilan berikutnya mengenai cache tanpa memanggil geocoder
  const second = await cache.resolve({ latitude: -7.94673, longitude: 112.61563 }, mockFetcher);
  assert.equal(fetchCalls, 1);
  assert.equal(second.fromCache, true);
  assert.equal(cache.stats().hits, 1);

  // forceRefresh melewati cache
  const refreshed = await cache.resolve({ latitude: -7.94671, longitude: 112.61561 }, mockFetcher, { forceRefresh: true });
  assert.equal(fetchCalls, 2);
  assert.equal(refreshed.fromCache, false);

  // LRU eviction ketika kapasitas 2 terlampaui
  await cache.resolve({ latitude: -7.9500, longitude: 112.6200 }, mockFetcher);
  // Touch titik kampus agar menjadi most-recently-used
  await cache.resolve({ latitude: -7.9467, longitude: 112.6156 }, mockFetcher);
  // Tambah entri ke-3 -> harus meng-evict -7.9500, 112.6200
  await cache.resolve({ latitude: -7.9600, longitude: 112.6300 }, mockFetcher);
  assert.equal(cache.stats().size, 2);
  assert.ok(cache.get({ latitude: -7.9467, longitude: 112.6156 }));
  assert.equal(cache.get({ latitude: -7.9500, longitude: 112.6200 }), null);

  // TTL expiration memicu fetch ulang
  currentTime += 11_000;
  const afterExpiry = await cache.resolve({ latitude: -7.9467, longitude: 112.6156 }, mockFetcher);
  assert.equal(afterExpiry.fromCache, false);

  // Hasil gagal tidak disimpan di cache
  const callsBeforeFail = fetchCalls;
  const failed = await cache.resolve(
    { latitude: -7.9700, longitude: 112.6400 },
    async () => {
      fetchCalls += 1;
      return { success: false, address: '', place: null, warning: 'Alamat tidak ditemukan' };
    }
  );
  assert.equal(failed.success, false);
  assert.equal(fetchCalls, callsBeforeFail + 1);
  assert.equal(cache.get({ latitude: -7.9700, longitude: 112.6400 }), null);
});

test('Week 11 Task 03 — Geofencing kampus (-7.9467, 112.6156), Haversine, Enter/Exit, dan Hysteresis 8-20m', () => {
  const campus = { latitude: DEFAULT_CAMPUS_GEOFENCE.latitude, longitude: DEFAULT_CAMPUS_GEOFENCE.longitude };

  // Validasi ambang batas hysteresis berada dalam rentang 8-20 meter untuk semua radius kampus
  for (const radius of GEOFENCE_RADIUS_OPTIONS) {
    const hysteresis = getDefaultHysteresisMeters(radius);
    assert.ok(
      hysteresis >= 8 && hysteresis <= 20,
      `Hysteresis untuk radius ${radius}m (${hysteresis}m) harus di rentang 8-20m`
    );
  }

  // Simulasi jitter di perbatasan radius 150m (hysteresis default 12m -> batas masuk 138m, batas keluar 162m)
  const border150 = { latitude: campus.latitude + 155 / 111000, longitude: campus.longitude };
  const dist150 = haversineDistanceMeters(border150, campus);
  assert.ok(dist150 > 150 && dist150 < 162, `Jarak (${dist150}m) harus antara 150m dan 162m`);

  const stayInside150 = calculateGeofenceTransition({
    wasInside: true,
    currentLocation: border150,
    center: campus,
    radius: 150,
  });
  assert.equal(stayInside150.hysteresis, 12);
  assert.equal(stayInside150.nowInside, true);
  assert.equal(stayInside150.event, null);

  const stayOutside150 = calculateGeofenceTransition({
    wasInside: false,
    currentLocation: border150,
    center: campus,
    radius: 150,
  });
  assert.equal(stayOutside150.nowInside, false);
  assert.equal(stayOutside150.event, null);

  // Transisi ENTER dan EXIT nyata di radius 300m
  const insidePoint = { latitude: campus.latitude + 50 / 111000, longitude: campus.longitude };
  const outsidePoint = { latitude: campus.latitude + 400 / 111000, longitude: campus.longitude };

  const enter = calculateGeofenceTransition({
    wasInside: false,
    currentLocation: insidePoint,
    center: campus,
    radius: 300,
  });
  assert.equal(enter.nowInside, true);
  assert.equal(enter.event, 'ENTER');
  assert.equal(enter.hysteresis, 20);

  const exit = calculateGeofenceTransition({
    wasInside: true,
    currentLocation: outsidePoint,
    center: campus,
    radius: 300,
  });
  assert.equal(exit.nowInside, false);
  assert.equal(exit.event, 'EXIT');
  assert.equal(exit.hysteresis, 20);
});

test('Week 11 Task 03 — Persistensi preferensi radius & pusat area AsyncStorage dengan fallback aman', () => {
  // Fallback saat AsyncStorage kosong atau corrupt
  const emptyParsed = parseGeofenceSettings(null);
  assert.equal(emptyParsed.center.latitude, -7.9467);
  assert.equal(emptyParsed.center.longitude, 112.6156);
  assert.equal(emptyParsed.radius, 300);

  const corruptParsed = parseGeofenceSettings('{invalid-json');
  assert.equal(corruptParsed.center.latitude, -7.9467);
  assert.equal(corruptParsed.radius, 300);

  // Radius di luar opsi 150/300/500 otomatis kembali ke default 300m
  const unsupportedRadius = parseGeofenceSettings(JSON.stringify({
    center: { latitude: -7.9512, longitude: 112.6199 },
    radius: 75,
    name: 'Titik Uji',
  }));
  assert.equal(unsupportedRadius.center.latitude, -7.9512);
  assert.equal(unsupportedRadius.radius, 300);
  assert.equal(unsupportedRadius.centerAddress, '');

  // Round-trip serialisasi pengaturan valid
  const serialized = serializeGeofenceSettings({
    center: { latitude: -7.9467, longitude: 112.6156 },
    radius: 500,
    name: 'Kampus Utama',
    centerAddress: 'Jl. Soekarno Hatta, Lowokwaru, Kota Malang',
  });
  const restored = parseGeofenceSettings(serialized);
  assert.deepEqual(restored, {
    center: { latitude: -7.9467, longitude: 112.6156 },
    radius: 500,
    name: 'Kampus Utama',
    centerAddress: 'Jl. Soekarno Hatta, Lowokwaru, Kota Malang',
  });
});

test('Week 11 Task 03 — Konfigurasi Battery Optimization (Balanced, interval 4-10s, jarak 10-25m, hysteresis 8-20m)', () => {
  const settings = getBatteryOptimizationSettings();
  assert.equal(settings.accuracyMode, 'Balanced');
  assert.ok(settings.timeIntervalMs >= BATTERY_OPTIMIZATION_BOUNDS.minTimeIntervalMs && settings.timeIntervalMs <= 10000);
  assert.ok(settings.distanceIntervalMeters >= BATTERY_OPTIMIZATION_BOUNDS.minDistanceIntervalMeters && settings.distanceIntervalMeters <= 25);
  assert.equal(settings.hysteresisMinMeters, 8);
  assert.equal(settings.hysteresisMaxMeters, 20);

  // Interval di bawah batas minimal di-clamp ke nilai aman (min 4000ms dan min 10m)
  const clampedLow = normalizeBatteryOptimizationConfig({ timeInterval: 500, distanceInterval: 2 });
  assert.equal(clampedLow.accuracyMode, 'Balanced');
  assert.equal(clampedLow.timeInterval, 4000);
  assert.equal(clampedLow.distanceInterval, 10);

  // Interval yang valid tetap dipertahankan
  const customValid = normalizeBatteryOptimizationConfig({ timeInterval: 6000, distanceInterval: 15 });
  assert.equal(customValid.timeInterval, 6000);
  assert.equal(customValid.distanceInterval, 15);
});
