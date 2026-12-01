import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import MapView, { Callout, Circle, Marker } from 'react-native-maps';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  getBatteryOptimizationConfig,
  getCurrentLocationWithAddress,
  getReverseGeocodeCacheStats,
  isLocationServiceEnabled,
  reverseGeocodeCoordinates,
} from '../services/location';
import {
  buildLocationErrorFallback,
  calculateBoundingRegion,
  calculateGeofenceTransition,
  CAMPUS_PRESETS,
  classifyLocationPermission,
  DEFAULT_CAMPUS_GEOFENCE,
  formatAccuracy,
  formatCoordinate,
  formatGeofenceEventLog,
  formatMarkerInfo,
  GEOFENCE_RADIUS_OPTIONS,
  getDefaultHysteresisMeters,
  getMarkerPinColor,
  hasValidCoordinates,
  haversineDistanceMeters,
  LOCATION_ERROR_CODES,
  parseGeofenceSettings,
  serializeGeofenceSettings,
} from '../utils/locationMath';
import { theme } from '../theme';

const DEFAULT_CAMPUS_CENTER = {
  latitude: DEFAULT_CAMPUS_GEOFENCE.latitude,
  longitude: DEFAULT_CAMPUS_GEOFENCE.longitude,
};

const FALLBACK_REGION = {
  // Titik awal peta default kampus (-7.9467, 112.6156); bukan lokasi GPS hardcoded pengguna.
  latitude: DEFAULT_CAMPUS_GEOFENCE.latitude,
  longitude: DEFAULT_CAMPUS_GEOFENCE.longitude,
  latitudeDelta: 0.025,
  longitudeDelta: 0.025,
};
const RADIUS_OPTIONS = GEOFENCE_RADIUS_OPTIONS;

function ActionButton({ title, onPress, disabled = false, secondary = false, icon = null }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      onPress={onPress}
      disabled={disabled}
      style={[styles.button, secondary && styles.secondaryButton, disabled && styles.disabledButton]}
    >
      <View style={styles.buttonInner}>
        {icon && <Ionicons name={icon} size={15} color={secondary ? theme.colors.primary : '#FFFFFF'} style={styles.buttonIcon} />}
        <Text style={[styles.buttonText, secondary && styles.secondaryButtonText]}>{title}</Text>
      </View>
    </Pressable>
  );
}

function InfoCard({ title, badge = null, children }) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHeaderRow}>
        <Text style={styles.cardTitle}>{title}</Text>
        {badge && (
          <View style={styles.cardBadge}>
            <Text style={styles.cardBadgeText}>{badge}</Text>
          </View>
        )}
      </View>
      {children}
    </View>
  );
}

export default function LocationScreen({ items = [], focusItem = null, onSelectItem, userId }) {
  const mapRef = useRef(null);
  const watchRef = useRef(null);
  const wasInsideRef = useRef(null);
  const isMountedRef = useRef(true);
  const isStartingTrackingRef = useRef(false);
  const trackingSessionRef = useRef(0);
  const centerGeocodeSeqRef = useRef(0);

  // State lokasi & GPS
  const [currentLocation, setCurrentLocation] = useState(null);
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [locationFallback, setLocationFallback] = useState(null);

  // State peta & camera position (Task 2)
  const [mapReady, setMapReady] = useState(false);
  const [cameraCenter, setCameraCenter] = useState(FALLBACK_REGION);
  const [currentZoom, setCurrentZoom] = useState(15);
  const [is3D, setIs3D] = useState(false);
  const [selectedMarker, setSelectedMarker] = useState(null);
  const [filterType, setFilterType] = useState('all'); // 'all' | 'Hilang' | 'Ditemukan'

  // State Reverse Geocoding Interaktif (Task 3)
  const [rgLat, setRgLat] = useState(String(DEFAULT_CAMPUS_GEOFENCE.latitude));
  const [rgLng, setRgLng] = useState(String(DEFAULT_CAMPUS_GEOFENCE.longitude));
  const [rgLoading, setRgLoading] = useState(false);
  const [rgResult, setRgResult] = useState(null);
  const [rgError, setRgError] = useState('');
  const [rgCacheStats, setRgCacheStats] = useState(() => getReverseGeocodeCacheStats());

  // State Geofencing (Task 3) — default Kampus (-7.9467, 112.6156) radius 300m
  const [geofenceName, setGeofenceName] = useState(DEFAULT_CAMPUS_GEOFENCE.name);
  const [geofenceCenter, setGeofenceCenter] = useState(DEFAULT_CAMPUS_CENTER);
  const [geofenceCenterAddress, setGeofenceCenterAddress] = useState(DEFAULT_CAMPUS_GEOFENCE.address);
  const [geofenceCenterAddressLoading, setGeofenceCenterAddressLoading] = useState(false);
  const [geofenceRadius, setGeofenceRadius] = useState(DEFAULT_CAMPUS_GEOFENCE.defaultRadius);
  const [tracking, setTracking] = useState(false);
  const [insideGeofence, setInsideGeofence] = useState(null);
  const [geofenceMessage, setGeofenceMessage] = useState('');
  const [lastEvent, setLastEvent] = useState('');
  const [eventHistory, setEventHistory] = useState([]);
  const [loadedSettingsKey, setLoadedSettingsKey] = useState(null);
  const settingsKey = useMemo(() => `temubarang.geofence.settings.v1.${userId ?? 'guest'}`, [userId]);

  const geofenceCenterRef = useRef(geofenceCenter);
  const geofenceRadiusRef = useRef(geofenceRadius);
  const geofenceNameRef = useRef(geofenceName);

  useEffect(() => {
    geofenceCenterRef.current = geofenceCenter;
    geofenceRadiusRef.current = geofenceRadius;
    geofenceNameRef.current = geofenceName;
  }, [geofenceCenter, geofenceRadius, geofenceName]);

  // Tambahkan peristiwa ke riwayat (maksimal 5 peristiwa terakhir)
  const addEventToHistory = useCallback((log) => {
    setEventHistory(prev => [log, ...prev].slice(0, 5));
  }, []);

  // Load geofence settings dari AsyncStorage dengan fallback pusat kampus default (-7.9467, 112.6156)
  useEffect(() => {
    let active = true;
    setLoadedSettingsKey(null);
    setGeofenceCenter(DEFAULT_CAMPUS_CENTER);
    setGeofenceRadius(DEFAULT_CAMPUS_GEOFENCE.defaultRadius);
    setGeofenceName(DEFAULT_CAMPUS_GEOFENCE.name);
    setGeofenceCenterAddress(DEFAULT_CAMPUS_GEOFENCE.address);
    AsyncStorage.getItem(settingsKey)
      .then(raw => {
        if (!active || !raw) return;
        const saved = parseGeofenceSettings(raw, DEFAULT_CAMPUS_GEOFENCE);
        setGeofenceCenter(saved.center);
        setGeofenceRadius(saved.radius);
        setGeofenceName(saved.name);
        setGeofenceCenterAddress(saved.centerAddress);
      })
      .catch(() => {})
      .finally(() => { if (active) setLoadedSettingsKey(settingsKey); });
    return () => { active = false; };
  }, [settingsKey]);

  // Simpan geofence settings (pusat area, radius, nama, alamat) ke AsyncStorage
  useEffect(() => {
    if (loadedSettingsKey !== settingsKey) return;
    AsyncStorage.setItem(
      settingsKey,
      serializeGeofenceSettings({
        center: geofenceCenter,
        radius: geofenceRadius,
        name: geofenceName,
        centerAddress: geofenceCenterAddress,
      })
    ).catch(() => {});
  }, [loadedSettingsKey, settingsKey, geofenceCenter, geofenceRadius, geofenceName, geofenceCenterAddress]);

  // Reverse geocoding on-demand & ter-cache untuk alamat pusat geofence
  const resolveGeofenceCenterAddress = useCallback(async (targetCenter, options = {}) => {
    if (!hasValidCoordinates(targetCenter)) {
      setGeofenceCenterAddress('');
      return;
    }
    const seq = ++centerGeocodeSeqRef.current;
    setGeofenceCenterAddressLoading(true);
    try {
      const res = await reverseGeocodeCoordinates(targetCenter, options);
      if (!isMountedRef.current || seq !== centerGeocodeSeqRef.current) return;
      setGeofenceCenterAddress(res.address || 'Alamat belum tersedia untuk koordinat ini');
      setRgCacheStats(getReverseGeocodeCacheStats());
    } catch {
      if (isMountedRef.current && seq === centerGeocodeSeqRef.current) {
        setGeofenceCenterAddress('Alamat tidak dapat dimuat');
      }
    } finally {
      if (isMountedRef.current && seq === centerGeocodeSeqRef.current) {
        setGeofenceCenterAddressLoading(false);
      }
    }
  }, []);

  // Laporan yang valid koordinatnya
  const mappedItems = useMemo(
    () => items.filter(item => hasValidCoordinates(item)),
    [items]
  );

  const lostCount = useMemo(() => mappedItems.filter(i => i.jenisLaporan === 'Hilang').length, [mappedItems]);
  const foundCount = useMemo(() => mappedItems.filter(i => i.jenisLaporan === 'Ditemukan').length, [mappedItems]);

  // Filter laporan aktif pada peta
  const filteredItems = useMemo(() => {
    if (filterType === 'all') return mappedItems;
    return mappedItems.filter(item => item.jenisLaporan === filterType);
  }, [mappedItems, filterType]);

  // Region awal peta
  const initialRegion = useMemo(() => {
    if (hasValidCoordinates(focusItem)) {
      return {
        latitude: Number(focusItem.latitude),
        longitude: Number(focusItem.longitude),
        latitudeDelta: 0.012,
        longitudeDelta: 0.012,
      };
    }
    if (mappedItems.length) {
      return {
        latitude: Number(mappedItems[0].latitude),
        longitude: Number(mappedItems[0].longitude),
        latitudeDelta: 0.025,
        longitudeDelta: 0.025,
      };
    }
    return FALLBACK_REGION;
  }, [focusItem?.id, focusItem?.latitude, focusItem?.longitude, mappedItems]);

  // Camera Controller: Animasi perpindahan kamera & region
  const moveCameraTo = useCallback((coordinate, options = {}) => {
    if (!coordinate || !mapRef.current) return;
    const target = {
      latitude: Number(coordinate.latitude),
      longitude: Number(coordinate.longitude),
    };
    const zoom = options.zoom ?? (is3D ? 17 : 16);
    const pitch = options.pitch ?? (is3D ? 45 : 0);
    const heading = options.heading ?? 0;
    const delta = options.delta || 0.012;

    try {
      if (typeof mapRef.current.animateCamera === 'function') {
        mapRef.current.animateCamera(
          {
            center: target,
            zoom,
            pitch,
            heading,
          },
          { duration: options.duration || 600 }
        );
      } else if (typeof mapRef.current.animateToRegion === 'function') {
        mapRef.current.animateToRegion(
          {
            ...target,
            latitudeDelta: delta,
            longitudeDelta: delta,
          },
          options.duration || 600
        );
      }
    } catch {
      if (typeof mapRef.current.animateToRegion === 'function') {
        mapRef.current.animateToRegion(
          {
            ...target,
            latitudeDelta: delta,
            longitudeDelta: delta,
          },
          options.duration || 600
        );
      }
    }
    setCameraCenter(target);
  }, [is3D]);

  // Ambil lokasi GPS perangkat aktual
  const captureCurrentLocation = useCallback(async () => {
    setLocationLoading(true);
    setLocationError('');
    setLocationFallback(null);
    try {
      const result = await getCurrentLocationWithAddress();
      if (!isMountedRef.current) return null;
      setRgCacheStats(getReverseGeocodeCacheStats());
      setCurrentLocation(result);
      moveCameraTo(result, { zoom: 16, delta: 0.012 });
      if (result.geocodingWarning) setLocationError(result.geocodingWarning);
      return result;
    } catch (error) {
      if (isMountedRef.current) {
        const fallback = buildLocationErrorFallback(error);
        setLocationError(fallback.message);
        setLocationFallback(fallback);
        const buttons = fallback.canOpenSettings
          ? [
              { text: 'Buka Pengaturan', onPress: () => Linking.openSettings().catch(() => {}) },
              { text: 'Tutup', style: 'cancel' },
            ]
          : [{ text: 'Mengerti' }];
        Alert.alert('Lokasi Tidak Tersedia', `${fallback.message}\n\n${fallback.fallbackHint}`, buttons);
      }
      return null;
    } finally {
      if (isMountedRef.current) setLocationLoading(false);
    }
  }, [moveCameraTo]);

  // Pusatkan peta ke koordinat GPS pengguna
  const centerToGPS = useCallback(async () => {
    if (hasValidCoordinates(currentLocation)) {
      moveCameraTo(currentLocation, { zoom: 16 });
      setSelectedMarker({
        type: 'user',
        latitude: currentLocation.latitude,
        longitude: currentLocation.longitude,
        accuracy: currentLocation.accuracy,
        address: currentLocation.address,
      });
    } else {
      const loc = await captureCurrentLocation();
      if (loc && hasValidCoordinates(loc)) {
        moveCameraTo(loc, { zoom: 16 });
        setSelectedMarker({
          type: 'user',
          latitude: loc.latitude,
          longitude: loc.longitude,
          accuracy: loc.accuracy,
          address: loc.address,
        });
      }
    }
  }, [currentLocation, captureCurrentLocation, moveCameraTo]);

  // Pusatkan ke seluruh marker laporan
  const fitAllMarkers = useCallback(() => {
    const coords = [];
    if (hasValidCoordinates(currentLocation)) {
      coords.push({ latitude: Number(currentLocation.latitude), longitude: Number(currentLocation.longitude) });
    }
    filteredItems.forEach(item => {
      if (hasValidCoordinates(item)) {
        coords.push({ latitude: Number(item.latitude), longitude: Number(item.longitude) });
      }
    });
    if (hasValidCoordinates(geofenceCenter)) {
      coords.push({ latitude: Number(geofenceCenter.latitude), longitude: Number(geofenceCenter.longitude) });
    }
    if (!coords.length) {
      moveCameraTo(FALLBACK_REGION);
      return;
    }
    if (typeof mapRef.current?.fitToCoordinates === 'function') {
      mapRef.current.fitToCoordinates(coords, {
        edgePadding: { top: 60, right: 60, bottom: 60, left: 60 },
        animated: true,
      });
    } else {
      const bounding = calculateBoundingRegion(coords);
      mapRef.current?.animateToRegion(bounding, 600);
    }
  }, [currentLocation, filteredItems, geofenceCenter, moveCameraTo]);

  // Zoom control
  const handleZoom = useCallback((direction) => {
    const deltaFactor = direction > 0 ? 1 : -1;
    if (!mapRef.current) return;
    if (typeof mapRef.current.getCamera === 'function') {
      mapRef.current.getCamera().then(cam => {
        if (!cam) return;
        const nextZoom = Math.min(20, Math.max(3, (cam.zoom || 15) + deltaFactor));
        mapRef.current.animateCamera({ ...cam, zoom: nextZoom }, { duration: 300 });
        setCurrentZoom(nextZoom);
      }).catch(() => {
        const delta = deltaFactor > 0 ? 0.007 : 0.035;
        const center = cameraCenter || initialRegion;
        mapRef.current.animateToRegion({
          latitude: center.latitude,
          longitude: center.longitude,
          latitudeDelta: delta,
          longitudeDelta: delta,
        }, 300);
      });
    } else {
      const delta = deltaFactor > 0 ? 0.007 : 0.035;
      const center = cameraCenter || initialRegion;
      mapRef.current?.animateToRegion({
        latitude: center.latitude,
        longitude: center.longitude,
        latitudeDelta: delta,
        longitudeDelta: delta,
      }, 300);
    }
  }, [cameraCenter, initialRegion]);

  // Toggle mode kamera 2D / 3D perspektif
  const toggle3D = useCallback(() => {
    const next3D = !is3D;
    setIs3D(next3D);
    if (!mapRef.current) return;
    const center = selectedMarker || currentLocation || cameraCenter || initialRegion;
    if (typeof mapRef.current.animateCamera === 'function') {
      mapRef.current.animateCamera({
        center: { latitude: Number(center.latitude), longitude: Number(center.longitude) },
        pitch: next3D ? 45 : 0,
        heading: 0,
        zoom: currentZoom || 16,
      }, { duration: 500 });
    }
  }, [is3D, selectedMarker, currentLocation, cameraCenter, initialRegion, currentZoom]);

  // Reset arah kamera ke Utara
  const resetNorth = useCallback(() => {
    if (!mapRef.current) return;
    const center = selectedMarker || currentLocation || cameraCenter || initialRegion;
    if (typeof mapRef.current.animateCamera === 'function') {
      mapRef.current.animateCamera({
        center: { latitude: Number(center.latitude), longitude: Number(center.longitude) },
        pitch: is3D ? 45 : 0,
        heading: 0,
        zoom: currentZoom || 16,
      }, { duration: 500 });
    }
  }, [is3D, selectedMarker, currentLocation, cameraCenter, initialRegion, currentZoom]);

  // Handle pemilihan marker
  const handleSelectMarker = useCallback((markerData) => {
    setSelectedMarker(markerData);
    moveCameraTo(markerData, { zoom: 16.5, delta: 0.008 });
  }, [moveCameraTo]);

  // Efek fokus pada item saat diarahkan dari Detail Barang
  useEffect(() => {
    if (hasValidCoordinates(focusItem)) {
      setSelectedMarker(focusItem);
      moveCameraTo(focusItem, { zoom: 16.5, delta: 0.010 });
    }
  }, [focusItem?.id, focusItem?.latitude, focusItem?.longitude, moveCameraTo]);

  // =========================================================================
  // TASK 3: REVERSE GEOCODING RUNNER (CACHED + ON-DEMAND)
  // =========================================================================
  const executeReverseGeocode = useCallback(async (targetLat, targetLng, options = {}) => {
    const lat = targetLat !== undefined ? targetLat : rgLat;
    const lng = targetLng !== undefined ? targetLng : rgLng;

    if (!hasValidCoordinates({ latitude: lat, longitude: lng })) {
      setRgError('Koordinat tidak valid. Masukkan latitude (-90 s/d 90) dan longitude (-180 s/d 180).');
      setRgResult(null);
      return;
    }

    setRgLoading(true);
    setRgError('');
    setRgResult(null);

    try {
      const res = await reverseGeocodeCoordinates({ latitude: lat, longitude: lng }, options);
      if (!isMountedRef.current) return;
      setRgCacheStats(getReverseGeocodeCacheStats());
      if (res.success && res.address) {
        setRgResult(res);
      } else {
        setRgError(res.warning || 'Alamat tidak ditemukan untuk koordinat tersebut.');
      }
    } catch (err) {
      if (isMountedRef.current) {
        setRgError(err?.message || 'Terjadi kesalahan saat memproses reverse geocoding.');
      }
    } finally {
      if (isMountedRef.current) setRgLoading(false);
    }
  }, [rgLat, rgLng]);

  // =========================================================================
  // TASK 3: GEOFENCING CORE & BATTERY OPTIMIZATION
  // =========================================================================
  const handleGeofenceEvaluation = useCallback((location, center, radius, areaName, { resetBaseline = false, allowInitialAlert = false } = {}) => {
    const result = calculateGeofenceTransition({
      wasInside: resetBaseline ? null : wasInsideRef.current,
      currentLocation: location,
      center,
      radius,
    });

    if (result.nowInside === null) return result;

    if ((resetBaseline || wasInsideRef.current === null) && !allowInitialAlert) {
      wasInsideRef.current = result.nowInside;
      setInsideGeofence(result.nowInside);
      const initialLog = result.nowInside
        ? `Perangkat terdeteksi di dalam area pantauan (${Math.round(result.distance)}m).`
        : `Perangkat terdeteksi di luar area pantauan (${Math.round(result.distance)}m).`;
      setLastEvent(initialLog);
      addEventToHistory(result.nowInside ? 'ENTER (Status Awal)' : 'EXIT (Status Awal)');
      return result;
    }

    if (wasInsideRef.current !== result.nowInside && result.event) {
      wasInsideRef.current = result.nowInside;
      setInsideGeofence(result.nowInside);
      const eventTitle = result.event === 'ENTER' ? '🔔 Memasuki Area Pantauan (ENTER)' : '⚠️ Keluar dari Area Pantauan (EXIT)';
      const eventMessage = result.event === 'ENTER'
        ? `Perangkat terdeteksi memasuki area pantauan "${areaName}". Jarak: ${Math.round(result.distance)} meter (Radius: ${radius}m, Hysteresis: ±${result.hysteresis}m).`
        : `Perangkat terdeteksi keluar dari area pantauan "${areaName}". Jarak: ${Math.round(result.distance)} meter (Radius: ${radius}m, Hysteresis: ±${result.hysteresis}m).`;
      const logEntry = formatGeofenceEventLog(result.event);
      setLastEvent(logEntry);
      addEventToHistory(logEntry);
      Alert.alert(eventTitle, eventMessage);
    }

    return result;
  }, [addEventToHistory]);

  // Geofencing tracking cleanup saat stop, unmount, atau aplikasi ke background
  const stopTracking = useCallback((reasonMessage = 'Pemantauan area dihentikan.') => {
    trackingSessionRef.current += 1;
    watchRef.current?.remove?.();
    watchRef.current = null;
    wasInsideRef.current = null;
    setInsideGeofence(null);
    setTracking(false);
    setGeofenceMessage(reasonMessage);
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    const appStateSub = AppState?.addEventListener?.('change', nextState => {
      if (nextState !== 'active' && watchRef.current) {
        trackingSessionRef.current += 1;
        watchRef.current?.remove?.();
        watchRef.current = null;
        wasInsideRef.current = null;
        if (isMountedRef.current) {
          setInsideGeofence(null);
          setTracking(false);
          setGeofenceMessage('Pemantauan dihentikan otomatis saat aplikasi diminimalkan untuk menghemat baterai.');
        }
      }
    });

    return () => {
      isMountedRef.current = false;
      trackingSessionRef.current += 1;
      watchRef.current?.remove?.();
      watchRef.current = null;
      appStateSub?.remove?.();
    };
  }, []);

  // Helper terpusat untuk memperbarui pusat area geofence tanpa duplikasi
  const updateGeofenceCenter = useCallback(({ center, name, address = '', nextRadius = null, message, zoom = 16.5, delta = 0.010 }) => {
    const resolvedRadius = RADIUS_OPTIONS.includes(Number(nextRadius)) ? Number(nextRadius) : geofenceRadiusRef.current;
    geofenceCenterRef.current = center;
    geofenceNameRef.current = name;
    geofenceRadiusRef.current = resolvedRadius;

    setGeofenceCenter(center);
    setGeofenceName(name);
    setGeofenceCenterAddress(address);
    if (nextRadius !== null && RADIUS_OPTIONS.includes(Number(nextRadius))) {
      setGeofenceRadius(resolvedRadius);
    }

    setGeofenceMessage(message);
    moveCameraTo(center, { zoom, delta });
    setSelectedMarker({
      type: 'geofence',
      latitude: center.latitude,
      longitude: center.longitude,
      radius: resolvedRadius,
      name,
      address,
    });

    if (watchRef.current && hasValidCoordinates(currentLocation)) {
      handleGeofenceEvaluation(currentLocation, center, resolvedRadius, name, { resetBaseline: true });
    } else {
      wasInsideRef.current = null;
      setInsideGeofence(null);
    }
  }, [currentLocation, handleGeofenceEvaluation, moveCameraTo]);

  // Gunakan hasil Reverse Geocoding sebagai Pusat Geofence
  const applyRgAsGeofenceCenter = useCallback(() => {
    if (!rgResult || !hasValidCoordinates(rgResult)) return;
    updateGeofenceCenter({
      center: { latitude: Number(rgResult.latitude), longitude: Number(rgResult.longitude) },
      name: rgResult.address?.split(',')[0] || 'Titik Hasil Geocoding',
      address: rgResult.address,
      message: 'Pusat area pantauan diperbarui dari hasil Reverse Geocoding.',
    });
  }, [rgResult, updateGeofenceCenter]);

  const setCenterToCurrentLocation = useCallback(() => {
    if (!hasValidCoordinates(currentLocation)) {
      Alert.alert('Lokasi Belum Tersedia', 'Ambil lokasi GPS terlebih dahulu.');
      return;
    }
    const center = {
      latitude: Number(currentLocation.latitude),
      longitude: Number(currentLocation.longitude),
    };
    updateGeofenceCenter({
      center,
      name: 'Lokasi GPS Pengguna',
      address: currentLocation.address || '',
      message: 'Pusat area pantauan menggunakan lokasi GPS saat ini.',
      zoom: 16,
      delta: 0.012,
    });
    if (!currentLocation.address) {
      resolveGeofenceCenterAddress(center);
    }
  }, [currentLocation, resolveGeofenceCenterAddress, updateGeofenceCenter]);

  const selectCampusPreset = useCallback((preset) => {
    const center = { latitude: preset.latitude, longitude: preset.longitude };
    updateGeofenceCenter({
      center,
      name: preset.name,
      address: preset.address || '',
      nextRadius: preset.defaultRadius || 300,
      message: `Pusat area pantauan diatur ke ${preset.name}.`,
    });
  }, [updateGeofenceCenter]);

  const handleMapLongPress = useCallback(event => {
    const coordinate = event?.nativeEvent?.coordinate;
    if (!hasValidCoordinates(coordinate)) return;
    const center = {
      latitude: Number(coordinate.latitude),
      longitude: Number(coordinate.longitude),
    };
    updateGeofenceCenter({
      center,
      name: 'Titik Terpilih pada Peta',
      address: '',
      message: 'Pusat area pantauan dipilih dari titik pada peta.',
    });
    resolveGeofenceCenterAddress(center);
  }, [resolveGeofenceCenterAddress, updateGeofenceCenter]);

  const startTracking = async () => {
    if (tracking || isStartingTrackingRef.current) return;
    isStartingTrackingRef.current = true;
    const sessionId = ++trackingSessionRef.current;
    setLocationError('');
    try {
      const serviceEnabled = await isLocationServiceEnabled();
      if (!isMountedRef.current || sessionId !== trackingSessionRef.current) return;
      if (!serviceEnabled) {
        const fallback = buildLocationErrorFallback({
          code: LOCATION_ERROR_CODES.SERVICES_DISABLED,
          message: 'Layanan GPS/lokasi pada perangkat tidak aktif. Mohon aktifkan GPS perangkat Anda terlebih dahulu.',
        });
        setLocationError(fallback.message);
        setLocationFallback(fallback);
        Alert.alert('GPS Tidak Aktif', `${fallback.message}\n\n${fallback.fallbackHint}`);
        return;
      }

      const permission = await Location.requestForegroundPermissionsAsync();
      if (!isMountedRef.current || sessionId !== trackingSessionRef.current) return;
      const classified = classifyLocationPermission(permission);
      if (!classified.granted) {
        const fallback = buildLocationErrorFallback(classified);
        setLocationError(fallback.message);
        setLocationFallback(fallback);
        Alert.alert('Izin Lokasi Ditolak', `${fallback.message}\n\n${fallback.fallbackHint}`);
        return;
      }

      let baseline = currentLocation;
      if (!hasValidCoordinates(baseline)) {
        baseline = await captureCurrentLocation();
      }
      if (!isMountedRef.current || sessionId !== trackingSessionRef.current) return;
      if (!hasValidCoordinates(baseline)) return;

      let center = geofenceCenterRef.current;
      let areaName = geofenceNameRef.current;
      if (!hasValidCoordinates(center)) {
        center = DEFAULT_CAMPUS_CENTER;
        areaName = DEFAULT_CAMPUS_GEOFENCE.name;
        geofenceCenterRef.current = center;
        geofenceNameRef.current = areaName;
        setGeofenceCenter(center);
        setGeofenceName(areaName);
        setGeofenceCenterAddress(DEFAULT_CAMPUS_GEOFENCE.address);
        setGeofenceMessage('Pusat area pantauan otomatis diatur ke Kampus Utama (-7.9467, 112.6156).');
      }

      if (Number.isFinite(baseline.accuracy) && baseline.accuracy > 100) {
        setLocationError('Akurasi GPS masih rendah (>100m). Tunggu di area terbuka sebelum memulai pemantauan.');
        return;
      }

      handleGeofenceEvaluation(baseline, center, geofenceRadiusRef.current, areaName, { resetBaseline: true });

      const optConfig = getBatteryOptimizationConfig();

      const subscription = await Location.watchPositionAsync(
        {
          accuracy: optConfig.accuracy,
          timeInterval: optConfig.timeInterval,
          distanceInterval: optConfig.distanceInterval,
          mayShowUserSettingsDialog: true,
        },
        position => {
          if (!isMountedRef.current || sessionId !== trackingSessionRef.current) return;
          const nextLocation = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy,
            timestamp: position.timestamp || Date.now(),
          };
          setCurrentLocation(previous => ({
            ...previous,
            ...nextLocation,
          }));

          if (Number.isFinite(nextLocation.accuracy) && nextLocation.accuracy > optConfig.accuracyThreshold) {
            setLocationError('Sinyal GPS kurang akurat (>100m); sampel diabaikan untuk menghemat daya & mencegah false alarm.');
            return;
          }

          handleGeofenceEvaluation(
            nextLocation,
            geofenceCenterRef.current,
            geofenceRadiusRef.current,
            geofenceNameRef.current
          );
        },
        message => {
          if (isMountedRef.current) {
            setLocationError(message || 'Pembaruan lokasi mengalami kendala.');
          }
        }
      );

      if (!isMountedRef.current || sessionId !== trackingSessionRef.current) {
        subscription?.remove?.();
        return;
      }

      watchRef.current?.remove?.();
      watchRef.current = subscription;
      setTracking(true);
      setGeofenceMessage('Pemantauan area aktif di foreground (Location Battery Optimization aktif).');
    } catch (error) {
      if (isMountedRef.current) {
        const message = error?.message || 'Pemantauan area tidak dapat dimulai.';
        setLocationError(message);
        Alert.alert('Geofencing Tidak Aktif', message);
      }
    } finally {
      isStartingTrackingRef.current = false;
    }
  };

  const changeRadius = nextRadius => {
    geofenceRadiusRef.current = nextRadius;
    setGeofenceRadius(nextRadius);
    if (watchRef.current && hasValidCoordinates(currentLocation) && hasValidCoordinates(geofenceCenterRef.current)) {
      setGeofenceMessage(`Radius pantauan diperbarui menjadi ${nextRadius}m (Hysteresis ±${getDefaultHysteresisMeters(nextRadius)}m).`);
      handleGeofenceEvaluation(currentLocation, geofenceCenterRef.current, nextRadius, geofenceNameRef.current);
    } else {
      setInsideGeofence(null);
      wasInsideRef.current = null;
      setGeofenceMessage(`Radius diperbarui menjadi ${nextRadius}m dan disimpan ke AsyncStorage.`);
    }
  };

  // Simulasi Pergerakan untuk Pengujian & Demo Evaluasi Praktikum
  const simulatePosition = useCallback((targetType) => {
    if (!hasValidCoordinates(geofenceCenter)) {
      Alert.alert('Pusat Belum Ditentukan', 'Tentukan pusat area pantauan terlebih dahulu.');
      return;
    }
    const center = geofenceCenter;
    // 1 deg latitude ~ 111,000 meter
    const offsetMeters = targetType === 'inside' ? Math.min(geofenceRadius * 0.35, 40) : geofenceRadius + 160;
    const latOffset = offsetMeters / 111000;
    const simCoords = {
      latitude: center.latitude + latOffset,
      longitude: center.longitude,
      accuracy: 12,
      timestamp: Date.now(),
      address: `Titik Simulasi Pengujian (${targetType === 'inside' ? 'Dalam Radius' : 'Luar Radius'})`,
    };

    setCurrentLocation(simCoords);
    moveCameraTo(simCoords, { zoom: 16.5 });

    const result = handleGeofenceEvaluation(simCoords, center, geofenceRadius, geofenceName);
    if (!result.event && result.nowInside !== null) {
      const note = `Perangkat berada ${result.nowInside ? 'di dalam' : 'di luar'} area pantauan (${Math.round(result.distance)}m).`;
      setLastEvent(note);
    }
  }, [geofenceCenter, geofenceRadius, geofenceName, moveCameraTo, handleGeofenceEvaluation]);

  const currentDistance = useMemo(() => {
    if (!hasValidCoordinates(currentLocation) || !hasValidCoordinates(geofenceCenter)) return null;
    return haversineDistanceMeters(currentLocation, geofenceCenter);
  }, [currentLocation, geofenceCenter]);

  // Selected Marker Info metadata
  const selectedInfo = useMemo(() => formatMarkerInfo(selectedMarker), [selectedMarker]);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.heading}>Lokasi & Intelligence</Text>
      <Text style={styles.description}>
        Pelacakan lokasi GPS, pemetaan interaktif, Reverse Geocoding, Geofencing area kampus, dan Location Battery Optimization.
      </Text>

      {/* ============================================================== */}
      {/* TASK 2: MAP VIEW, CAMERA POSITION, MARKER & LOCATION INFO     */}
      {/* ============================================================== */}
      <InfoCard title="Task 2 — Peta & Lokasi Laporan" badge={`${mappedItems.length} Titik Terdata`}>
        <Text style={styles.bodyText}>
          Peta interaktif menggunakan Maps SDK untuk memvisualisasikan posisi pengguna (marker biru), barang hilang (marker merah), dan barang ditemukan (marker hijau).
        </Text>

        {/* Filter Chip Row */}
        <View style={styles.filterChipRow}>
          {[
            { key: 'all', label: `Semua (${mappedItems.length})` },
            { key: 'Hilang', label: `Hilang (${lostCount})`, color: '#DC2626' },
            { key: 'Ditemukan', label: `Temuan (${foundCount})`, color: '#16A34A' },
          ].map(f => {
            const active = filterType === f.key;
            return (
              <Pressable
                key={f.key}
                onPress={() => setFilterType(f.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.filterChip, active && styles.filterChipActive]}
              >
                {f.color ? <View style={[styles.filterDot, { backgroundColor: f.color }]} /> : null}
                <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
                  {f.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Container Peta dengan HUD dan Kontrol Kamera */}
        <View style={styles.mapFrame}>
          <MapView
            ref={mapRef}
            style={styles.map}
            initialRegion={initialRegion}
            onMapReady={() => setMapReady(true)}
            onRegionChangeComplete={(region) => {
              setCameraCenter(region);
              if (region.latitudeDelta) {
                const zoom = Math.round(Math.log(360 / region.latitudeDelta) / Math.LN2);
                setCurrentZoom(Math.min(20, Math.max(3, zoom)));
              }
            }}
            onLongPress={handleMapLongPress}
            toolbarEnabled
            loadingEnabled
            loadingIndicatorColor={theme.colors.primary}
            loadingBackgroundColor="#F8FAFC"
            showsCompass={false}
            showsScale
          >
            {/* Marker Lokasi Pengguna (Aktual dari GPS) */}
            {hasValidCoordinates(currentLocation) ? (
              <>
                {Number.isFinite(currentLocation.accuracy) && (
                  <Circle
                    center={{ latitude: Number(currentLocation.latitude), longitude: Number(currentLocation.longitude) }}
                    radius={Math.min(250, Math.max(20, Number(currentLocation.accuracy)))}
                    strokeColor="rgba(21, 101, 192, 0.45)"
                    fillColor="rgba(21, 101, 192, 0.12)"
                    strokeWidth={1.5}
                  />
                )}
                <Marker
                  coordinate={{ latitude: Number(currentLocation.latitude), longitude: Number(currentLocation.longitude) }}
                  title="Lokasi Pengguna (Saya)"
                  description={currentLocation.address || `Lat: ${formatCoordinate(currentLocation.latitude)}, Lng: ${formatCoordinate(currentLocation.longitude)}`}
                  pinColor={getMarkerPinColor('user')}
                  onPress={() => handleSelectMarker({
                    type: 'user',
                    latitude: currentLocation.latitude,
                    longitude: currentLocation.longitude,
                    accuracy: currentLocation.accuracy,
                    address: currentLocation.address,
                  })}
                >
                  <Callout onPress={() => handleSelectMarker({
                    type: 'user',
                    latitude: currentLocation.latitude,
                    longitude: currentLocation.longitude,
                    accuracy: currentLocation.accuracy,
                    address: currentLocation.address,
                  })}>
                    <View style={styles.calloutBox}>
                      <Text style={styles.calloutTitle}>🔵 Lokasi Pengguna (Saya)</Text>
                      <Text style={styles.calloutDesc}>{currentLocation.address || 'Posisi perangkat GPS saat ini'}</Text>
                      <Text style={styles.calloutCoords}>{formatCoordinate(currentLocation.latitude)}, {formatCoordinate(currentLocation.longitude)}</Text>
                    </View>
                  </Callout>
                </Marker>
              </>
            ) : null}

            {/* Marker Laporan Barang Hilang & Barang Ditemukan */}
            {filteredItems.map(item => {
              const isLost = item.jenisLaporan === 'Hilang';
              const pinColor = getMarkerPinColor(item.jenisLaporan);
              return (
                <Marker
                  key={`barang-${item.id}`}
                  coordinate={{ latitude: Number(item.latitude), longitude: Number(item.longitude) }}
                  title={item.nama}
                  description={`${isLost ? '🔴 Barang Hilang' : '🟢 Barang Ditemukan'} • ${item.lokasi || ''}`}
                  pinColor={pinColor}
                  onPress={() => handleSelectMarker(item)}
                >
                  <Callout onPress={() => {
                    handleSelectMarker(item);
                    onSelectItem?.(item);
                  }}>
                    <View style={styles.calloutBox}>
                      <Text style={styles.calloutTitle}>{isLost ? '🔴' : '🟢'} {item.nama}</Text>
                      <Text style={styles.calloutDesc}>{item.lokasi || 'Lokasi kejadian'}</Text>
                      <Text style={styles.calloutCoords}>{formatCoordinate(item.latitude)}, {formatCoordinate(item.longitude)}</Text>
                      <Text style={styles.calloutActionText}>Ketuk untuk buka detail →</Text>
                    </View>
                  </Callout>
                </Marker>
              );
            })}

            {/* Marker & Radius Geofence (Task 3) */}
            {hasValidCoordinates(geofenceCenter) ? (
              <>
                <Circle
                  center={geofenceCenter}
                  radius={geofenceRadius}
                  strokeColor="rgba(124, 58, 237, 0.9)"
                  fillColor="rgba(124, 58, 237, 0.16)"
                  strokeWidth={2}
                />
                <Marker
                  coordinate={geofenceCenter}
                  title={`Pusat: ${geofenceName}`}
                  description={`Radius ${geofenceRadius}m • ${geofenceCenterAddress || 'Menunggu alamat...'}`}
                  pinColor={getMarkerPinColor('geofence')}
                  onPress={() => handleSelectMarker({
                    type: 'geofence',
                    latitude: geofenceCenter.latitude,
                    longitude: geofenceCenter.longitude,
                    radius: geofenceRadius,
                    name: geofenceName,
                    address: geofenceCenterAddress,
                  })}
                />
              </>
            ) : null}
          </MapView>

          {/* Loading Overlay saat peta diinisialisasi */}
          {!mapReady && (
            <View style={styles.mapLoadingOverlay}>
              <ActivityIndicator size="small" color={theme.colors.primary} />
              <Text style={styles.mapLoadingText}>Memuat peta...</Text>
            </View>
          )}

          {/* HUD: Posisi Kamera & Koordinat Live */}
          <View style={styles.mapHud}>
            <View style={styles.hudBadge}>
              <Ionicons name="compass-outline" size={13} color="#FFFFFF" style={{ marginRight: 4 }} />
              <Text style={styles.hudText} numberOfLines={1}>
                {formatCoordinate(cameraCenter.latitude)}, {formatCoordinate(cameraCenter.longitude)}
                {is3D ? ' • 3D 45°' : ''}
              </Text>
            </View>
          </View>

          {/* Kontrol Kamera Melayang */}
          <View style={styles.mapControlsOverlay}>
            <Pressable
              onPress={centerToGPS}
              style={[styles.mapControlBtn, hasValidCoordinates(currentLocation) && styles.mapControlBtnActive]}
              accessibilityLabel="Pusatkan peta ke lokasi GPS pengguna"
              accessibilityRole="button"
            >
              <Ionicons
                name="locate"
                size={20}
                color={hasValidCoordinates(currentLocation) ? theme.colors.primary : '#4B5563'}
              />
            </Pressable>

            <Pressable
              onPress={fitAllMarkers}
              style={styles.mapControlBtn}
              accessibilityLabel="Pusatkan peta untuk melihat semua marker"
              accessibilityRole="button"
            >
              <Ionicons name="scan-outline" size={19} color="#4B5563" />
            </Pressable>

            <Pressable
              onPress={toggle3D}
              style={[styles.mapControlBtn, is3D && styles.mapControlBtnActive]}
              accessibilityLabel="Beralih sudut pandang 2D dan 3D"
              accessibilityRole="button"
            >
              <Text style={[styles.controlBtnText, is3D && styles.controlBtnTextActive]}>3D</Text>
            </Pressable>

            <Pressable
              onPress={resetNorth}
              style={styles.mapControlBtn}
              accessibilityLabel="Arahkan peta ke Utara"
              accessibilityRole="button"
            >
              <Ionicons name="compass" size={19} color="#4B5563" />
            </Pressable>

            <Pressable
              onPress={() => handleZoom(1)}
              style={styles.mapControlBtn}
              accessibilityLabel="Perbesar peta"
              accessibilityRole="button"
            >
              <Ionicons name="add" size={20} color="#4B5563" />
            </Pressable>

            <Pressable
              onPress={() => handleZoom(-1)}
              style={styles.mapControlBtn}
              accessibilityLabel="Perkecil peta"
              accessibilityRole="button"
            >
              <Ionicons name="remove" size={20} color="#4B5563" />
            </Pressable>
          </View>
        </View>

        {/* Legend Row */}
        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: '#1565C0' }]} />
            <Text style={styles.legendText}>Lokasi Saya</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: '#DC2626' }]} />
            <Text style={styles.legendText}>Barang Hilang ({lostCount})</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: '#16A34A' }]} />
            <Text style={styles.legendText}>Barang Ditemukan ({foundCount})</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: '#7C3AED' }]} />
            <Text style={styles.legendText}>Geofence ({geofenceRadius}m)</Text>
          </View>
        </View>

        {/* KARTU INFORMASI MARKER TERPILIH */}
        {selectedMarker ? (
          <View style={styles.selectedMarkerCard}>
            <View style={styles.selectedMarkerHeader}>
              <View
                style={[
                  styles.markerBadge,
                  {
                    backgroundColor:
                      selectedMarker.type === 'user'
                        ? '#E3F2FD'
                        : selectedMarker.type === 'geofence'
                        ? '#F3E8FF'
                        : selectedMarker.jenisLaporan === 'Hilang'
                        ? '#FEE2E2'
                        : '#DCFCE7',
                  },
                ]}
              >
                <Text
                  style={[
                    styles.markerBadgeText,
                    {
                      color:
                        selectedMarker.type === 'user'
                          ? '#1565C0'
                          : selectedMarker.type === 'geofence'
                          ? '#7C3AED'
                          : selectedMarker.jenisLaporan === 'Hilang'
                          ? '#DC2626'
                          : '#16A34A',
                    },
                  ]}
                >
                  {selectedInfo?.typeLabel || 'Titik Laporan'}
                </Text>
              </View>
              <Pressable
                onPress={() => setSelectedMarker(null)}
                hitSlop={10}
                style={styles.closeMarkerBtn}
                accessibilityLabel="Tutup informasi marker"
                accessibilityRole="button"
              >
                <Ionicons name="close" size={18} color="#64748B" />
              </Pressable>
            </View>

            <Text style={styles.selectedMarkerTitle}>{selectedInfo?.title}</Text>

            {selectedMarker.kategori ? (
              <Text style={styles.selectedMarkerCategory}>Kategori: {selectedMarker.kategori}</Text>
            ) : null}

            <View style={styles.selectedCoordsBox}>
              <View style={styles.coordCol}>
                <Text style={styles.coordLabel}>Latitude</Text>
                <Text style={styles.coordVal}>{selectedInfo?.latitude}</Text>
              </View>
              <View style={styles.coordDivider} />
              <View style={styles.coordCol}>
                <Text style={styles.coordLabel}>Longitude</Text>
                <Text style={styles.coordVal}>{selectedInfo?.longitude}</Text>
              </View>
            </View>

            <Text style={styles.selectedMarkerAddress}>
              📍 {selectedInfo?.address || 'Lokasi koordinat pada peta.'}
            </Text>

            {selectedInfo?.accuracy ? (
              <Text style={styles.selectedMarkerAccuracy}>
                Akurasi GPS: {selectedInfo.accuracy}
              </Text>
            ) : null}

            <View style={styles.selectedMarkerActions}>
              <Pressable
                onPress={() => moveCameraTo(selectedMarker, { zoom: 17 })}
                style={styles.markerActionSecondary}
                accessibilityRole="button"
              >
                <Ionicons name="locate" size={15} color={theme.colors.primary} style={{ marginRight: 5 }} />
                <Text style={styles.markerActionSecondaryText}>Pusatkan Kamera</Text>
              </Pressable>
              {selectedMarker.type !== 'user' && selectedMarker.type !== 'geofence' && (
                <Pressable
                  onPress={() => onSelectItem?.(selectedMarker)}
                  style={styles.markerActionPrimary}
                  accessibilityRole="button"
                >
                  <Text style={styles.markerActionPrimaryText}>Buka Detail Laporan →</Text>
                </Pressable>
              )}
            </View>
          </View>
        ) : (
          <View style={styles.emptySelectionBox}>
            <Ionicons name="information-circle-outline" size={18} color="#7C8BA0" style={{ marginRight: 6 }} />
            <Text style={styles.emptySelectionText}>
              Ketuk salah satu marker pada peta untuk melihat koordinat presisi dan informasi detail laporan.
            </Text>
          </View>
        )}
      </InfoCard>

      {/* ============================================================== */}
      {/* TASK 1: GPS LOCATION SENSOR & COORDINATE DISPLAY               */}
      {/* ============================================================== */}
      <InfoCard
        title="Task 1 — GPS Location Perangkat"
        badge={
          hasValidCoordinates(currentLocation)
            ? 'GPS Terhubung'
            : locationFallback?.isPermissionDenied
            ? 'Izin Ditolak'
            : 'Balanced Mode'
        }
      >
        <Text style={styles.bodyText}>
          Ambil koordinat perangkat aktual menggunakan Location API (expo-location) dengan akurasi Balanced.
        </Text>
        {currentLocation ? (
          <View style={styles.coordinateBox}>
            <View style={styles.coordinateGrid}>
              <View style={styles.coordCol}>
                <Text style={styles.coordinateLabel}>Latitude (Desimal)</Text>
                <Text style={styles.coordinateValue}>{formatCoordinate(currentLocation.latitude)}°</Text>
              </View>
              <View style={styles.coordDivider} />
              <View style={styles.coordCol}>
                <Text style={styles.coordinateLabel}>Longitude (Desimal)</Text>
                <Text style={styles.coordinateValue}>{formatCoordinate(currentLocation.longitude)}°</Text>
              </View>
            </View>
            <Text style={styles.coordinateLabel}>Toleransi Akurasi GPS</Text>
            <Text style={styles.coordinateValue}>
              {formatAccuracy(currentLocation.accuracy)}
            </Text>
            <Text style={styles.addressText}>
              {currentLocation.address || 'Alamat hasil reverse geocoding belum tersedia. Koordinat GPS tetap akurat dan tersimpan.'}
            </Text>
          </View>
        ) : (
          <Text style={styles.muted}>Lokasi perangkat belum diambil. Tekan tombol di bawah untuk membaca GPS aktual.</Text>
        )}

        {locationError ? (
          <View style={styles.errorBox}>
            <Ionicons name="warning-outline" size={16} color={theme.colors.danger} style={{ marginRight: 6 }} />
            <View style={{ flex: 1 }}>
              <Text style={styles.errorText}>{locationError}</Text>
              {locationFallback?.fallbackHint ? (
                <Text style={styles.fallbackHintText}>{locationFallback.fallbackHint}</Text>
              ) : null}
            </View>
          </View>
        ) : null}

        <View style={styles.gpsActionRow}>
          <ActionButton
            title={locationLoading ? 'Mengambil GPS...' : '📍 Ambil Lokasi Saya'}
            onPress={captureCurrentLocation}
            disabled={locationLoading}
            icon="navigate-outline"
          />
          {locationFallback?.canOpenSettings && (
            <ActionButton
              title="Buka Pengaturan Izin Lokasi"
              onPress={() => Linking.openSettings().catch(() => {})}
              secondary
              icon="settings-outline"
            />
          )}
          {hasValidCoordinates(currentLocation) && (
            <ActionButton
              title="Pusatkan Peta ke Saya"
              onPress={centerToGPS}
              secondary
              icon="locate-outline"
            />
          )}
        </View>
        {locationLoading ? <ActivityIndicator color="#1565C0" style={styles.spinner} /> : null}
      </InfoCard>

      {/* ============================================================== */}
      {/* TASK 3: REVERSE GEOCODING (CACHING + ON-DEMAND)                */}
      {/* ============================================================== */}
      <InfoCard title="Task 3 — Reverse Geocoding" badge="Cached • On-Demand">
        <Text style={styles.bodyText}>
          Ubah koordinat Latitude dan Longitude menjadi alamat lengkap (jalan, distrik, kota) menggunakan Location.reverseGeocodeAsync. Pemanggilan bersifat on-demand dengan cache koordinat agar hemat kuota dan baterai.
        </Text>

        <Text style={styles.label}>Pilih Sumber Koordinat:</Text>
        <View style={styles.presetChipRow}>
          <Pressable
            onPress={() => {
              const lat = String(DEFAULT_CAMPUS_GEOFENCE.latitude);
              const lng = String(DEFAULT_CAMPUS_GEOFENCE.longitude);
              setRgLat(lat);
              setRgLng(lng);
              executeReverseGeocode(lat, lng);
            }}
            style={styles.presetChip}
          >
            <Ionicons name="school-outline" size={13} color={theme.colors.primary} style={{ marginRight: 4 }} />
            <Text style={styles.presetChipText}>Kampus Default (-7.9467, 112.6156)</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              setRgLat('-7.9666');
              setRgLng('112.6326');
              executeReverseGeocode('-7.9666', '112.6326');
            }}
            style={styles.presetChip}
          >
            <Ionicons name="business-outline" size={13} color={theme.colors.primary} style={{ marginRight: 4 }} />
            <Text style={styles.presetChipText}>Pusat Kota (-7.9666, 112.6326)</Text>
          </Pressable>

          {hasValidCoordinates(currentLocation) && (
            <Pressable
              onPress={() => {
                const lat = String(currentLocation.latitude);
                const lng = String(currentLocation.longitude);
                setRgLat(lat);
                setRgLng(lng);
                executeReverseGeocode(lat, lng);
              }}
              style={styles.presetChip}
            >
              <Ionicons name="navigate-outline" size={13} color={theme.colors.primary} style={{ marginRight: 4 }} />
              <Text style={styles.presetChipText}>GPS Pengguna</Text>
            </Pressable>
          )}

          {hasValidCoordinates(selectedMarker) && (
            <Pressable
              onPress={() => {
                const lat = String(selectedMarker.latitude);
                const lng = String(selectedMarker.longitude);
                setRgLat(lat);
                setRgLng(lng);
                executeReverseGeocode(lat, lng);
              }}
              style={styles.presetChip}
            >
              <Ionicons name="pin-outline" size={13} color={theme.colors.primary} style={{ marginRight: 4 }} />
              <Text style={styles.presetChipText}>Titik Terpilih Peta</Text>
            </Pressable>
          )}
        </View>

        {/* Input Koordinat Manual */}
        <View style={styles.rgInputRow}>
          <View style={styles.rgInputCol}>
            <Text style={styles.inputMiniLabel}>Latitude</Text>
            <TextInput
              value={rgLat}
              onChangeText={setRgLat}
              placeholder="-7.9467"
              keyboardType="numeric"
              style={styles.rgTextInput}
            />
          </View>
          <View style={styles.rgInputCol}>
            <Text style={styles.inputMiniLabel}>Longitude</Text>
            <TextInput
              value={rgLng}
              onChangeText={setRgLng}
              placeholder="112.6156"
              keyboardType="numeric"
              style={styles.rgTextInput}
            />
          </View>
        </View>

        <ActionButton
          title={rgLoading ? 'Menerjemahkan Alamat...' : '🔍 Terjemahkan Alamat (Reverse Geocode)'}
          onPress={() => executeReverseGeocode()}
          disabled={rgLoading}
          icon="search-outline"
        />

        <Text style={styles.hint}>
          Status Cache Geocoding: {rgCacheStats.size} titik tersimpan • {rgCacheStats.hits} cache hit (hemat kuota API).
        </Text>

        {rgLoading && (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color={theme.colors.primary} />
            <Text style={styles.loadingBoxText}>Menghubungi layanan geocoding perangkat...</Text>
          </View>
        )}

        {rgError ? (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle-outline" size={16} color={theme.colors.danger} style={{ marginRight: 6 }} />
            <Text style={styles.errorText}>{rgError}</Text>
          </View>
        ) : null}

        {rgResult && (
          <View style={styles.rgResultCard}>
            <View style={styles.rgResultHeader}>
              <Ionicons name="checkmark-circle" size={18} color={theme.colors.success} style={{ marginRight: 6 }} />
              <Text style={styles.rgResultTitle}>Alamat Berhasil Ditemukan</Text>
              <View style={[styles.rgCacheBadge, rgResult.fromCache ? styles.rgCacheHit : styles.rgCacheLive]}>
                <Text style={[styles.rgCacheBadgeText, rgResult.fromCache ? styles.rgCacheHitText : styles.rgCacheLiveText]}>
                  {rgResult.fromCache ? 'Dari Cache' : 'Live Geocoder'}
                </Text>
              </View>
            </View>
            <Text style={styles.rgResultAddress}>{rgResult.address}</Text>

            {rgResult.place && (
              <View style={styles.rgDetailsBox}>
                {rgResult.place.street ? (
                  <Text style={styles.rgDetailRow}>• <Text style={styles.rgBold}>Jalan:</Text> {rgResult.place.street} {rgResult.place.streetNumber || ''}</Text>
                ) : null}
                {rgResult.place.district ? (
                  <Text style={styles.rgDetailRow}>• <Text style={styles.rgBold}>Distrik/Kelurahan:</Text> {rgResult.place.district}</Text>
                ) : null}
                {rgResult.place.city ? (
                  <Text style={styles.rgDetailRow}>• <Text style={styles.rgBold}>Kota/Kabupaten:</Text> {rgResult.place.city}</Text>
                ) : null}
                {rgResult.place.region ? (
                  <Text style={styles.rgDetailRow}>• <Text style={styles.rgBold}>Provinsi:</Text> {rgResult.place.region}</Text>
                ) : null}
                {rgResult.place.postalCode ? (
                  <Text style={styles.rgDetailRow}>• <Text style={styles.rgBold}>Kode Pos:</Text> {rgResult.place.postalCode}</Text>
                ) : null}
                {rgResult.place.country ? (
                  <Text style={styles.rgDetailRow}>• <Text style={styles.rgBold}>Negara:</Text> {rgResult.place.country}</Text>
                ) : null}
              </View>
            )}

            <ActionButton
              title="📍 Jadikan Pusat Area Geofence"
              onPress={applyRgAsGeofenceCenter}
              secondary
              icon="radio-outline"
            />
            {rgResult.fromCache && (
              <ActionButton
                title="↻ Perbarui Alamat Langsung (Bypass Cache)"
                onPress={() => executeReverseGeocode(rgResult.latitude, rgResult.longitude, { forceRefresh: true })}
                secondary
                icon="refresh-outline"
              />
            )}
          </View>
        )}
      </InfoCard>

      {/* ============================================================== */}
      {/* TASK 3: GEOFENCING (AREA PANTAUAN KAMPUS)                      */}
      {/* ============================================================== */}
      <InfoCard title="Task 3 — Geofencing Area Kampus" badge={tracking ? 'Memantau' : 'Standby'}>
        <Text style={styles.bodyText}>
          Pantau perimeter area kampus (default: -7.9467, 112.6156) dengan pilihan radius 150m, 300m, atau 500m. Sistem menghitung jarak via Haversine Formula dan mendeteksi Enter/Exit dengan ambang Hysteresis 8–20m.
        </Text>

        <Text style={styles.label}>Pilih Zona Pantauan Kampus (Preset):</Text>
        <View style={styles.campusPresetRow}>
          {CAMPUS_PRESETS.map(preset => {
            const active = geofenceName === preset.name;
            return (
              <Pressable
                key={preset.id}
                onPress={() => selectCampusPreset(preset)}
                style={[styles.campusPresetChip, active && styles.campusPresetChipActive]}
              >
                <Text style={[styles.campusPresetTitle, active && styles.campusPresetTitleActive]}>
                  {preset.name}
                </Text>
                <Text style={[styles.campusPresetDesc, active && styles.campusPresetDescActive]} numberOfLines={1}>
                  {preset.description}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <ActionButton
          title="Gunakan Lokasi GPS Saya sebagai Pusat"
          onPress={setCenterToCurrentLocation}
          secondary
          disabled={!hasValidCoordinates(currentLocation)}
          icon="navigate-outline"
        />

        <Text style={styles.label}>Pilih Radius Pantauan (150m / 300m / 500m):</Text>
        <View style={styles.radiusRow}>
          {RADIUS_OPTIONS.map(option => (
            <Pressable
              key={option}
              onPress={() => changeRadius(option)}
              accessibilityRole="button"
              accessibilityState={{ selected: geofenceRadius === option }}
              style={[styles.radiusChip, geofenceRadius === option && styles.radiusChipSelected]}
            >
              <Text style={[styles.radiusText, geofenceRadius === option && styles.radiusTextSelected]}>{option} m</Text>
            </Pressable>
          ))}
        </View>

        {/* Informasi Area & Status Geofencing */}
        {geofenceCenter ? (
          <View style={styles.geofenceInfo}>
            <View style={styles.geofenceInfoHeader}>
              <Text style={styles.geofenceAreaName}>{geofenceName}</Text>
              <View
                style={[
                  styles.geofenceStatusBadge,
                  insideGeofence === true
                    ? styles.badgeInside
                    : insideGeofence === false
                    ? styles.badgeOutside
                    : styles.badgeIdle,
                ]}
              >
                <Text
                  style={[
                    styles.geofenceStatusText,
                    insideGeofence === true
                      ? styles.textInside
                      : insideGeofence === false
                      ? styles.textOutside
                      : styles.textIdle,
                  ]}
                >
                  {insideGeofence === true
                    ? '● DI DALAM AREA'
                    : insideGeofence === false
                    ? '○ DI LUAR AREA'
                    : 'STANDBY / BELUM DIPANTAU'}
                </Text>
              </View>
            </View>

            <Text style={styles.bodyText}>
              Koordinat Pusat: {formatCoordinate(geofenceCenter.latitude)}, {formatCoordinate(geofenceCenter.longitude)}
            </Text>
            <Text style={styles.bodyText}>
              Alamat Pusat: {geofenceCenterAddressLoading ? 'Memuat alamat...' : geofenceCenterAddress || 'Ketuk tombol di bawah untuk memuat alamat on-demand'}
            </Text>
            <Text style={styles.bodyText}>
              Radius Pantauan: {geofenceRadius} meter • Hysteresis: ±{getDefaultHysteresisMeters(geofenceRadius)} meter (8–20m)
            </Text>
            {currentDistance !== null ? (
              <Text style={styles.distanceText}>
                Jarak Perangkat ke Pusat: <Text style={styles.rgBold}>{Math.round(currentDistance)} meter</Text>
              </Text>
            ) : (
              <Text style={styles.distanceText}>Posisi perangkat belum tersedia untuk mengukur jarak.</Text>
            )}
            <Pressable
              onPress={() => resolveGeofenceCenterAddress(geofenceCenter)}
              disabled={geofenceCenterAddressLoading}
              style={styles.centerAddressBtn}
              accessibilityRole="button"
            >
              <Ionicons name="location-outline" size={13} color={theme.colors.violet} style={{ marginRight: 4 }} />
              <Text style={styles.centerAddressBtnText}>
                {geofenceCenterAddressLoading ? 'Memuat Alamat...' : 'Muat / Segarkan Alamat Pusat (On-Demand)'}
              </Text>
            </Pressable>
          </View>
        ) : (
          <Text style={styles.muted}>Pusat area belum ditentukan. Pilih zona kampus di atas atau tekan lama titik pada peta.</Text>
        )}

        {geofenceMessage ? <Text style={styles.successText}>{geofenceMessage}</Text> : null}
        {lastEvent ? <Text style={styles.eventText}>Peristiwa Terakhir: {lastEvent}</Text> : null}

        {/* Riwayat Event Log */}
        {eventHistory.length > 0 && (
          <View style={styles.historyBox}>
            <Text style={styles.historyTitle}>Log Peristiwa Geofencing:</Text>
            {eventHistory.map((h, idx) => (
              <Text key={`log-${idx}`} style={styles.historyItem}>• {h}</Text>
            ))}
          </View>
        )}

        {/* Tombol Pemantauan GPS Foreground */}
        <ActionButton
          title={tracking ? 'Hentikan Pemantauan Area' : '▶ Mulai Pemantauan Area (Foreground GPS)'}
          onPress={() => (tracking ? stopTracking() : startTracking())}
          disabled={locationLoading}
          secondary={tracking}
          icon={tracking ? 'stop-circle-outline' : 'play-circle-outline'}
        />

        {/* Uji Simulasi untuk Evaluasi & Demo Praktikum */}
        <View style={styles.simulationCard}>
          <Text style={styles.simulationHeader}>🧪 Uji Simulasi Event (Masuk / Keluar Area)</Text>
          <Text style={styles.simulationNote}>
            Gunakan tombol simulasi ini untuk menguji deteksi Enter Event dan Exit Event secara instan berdasarkan kalkulasi Haversine tanpa harus berpindah ratusan meter secara fisik.
          </Text>
          <View style={styles.simulationBtnRow}>
            <Pressable
              onPress={() => simulatePosition('inside')}
              style={[styles.simButton, styles.simButtonInside]}
            >
              <Text style={styles.simButtonText}>Simulasi Masuk (ENTER)</Text>
            </Pressable>
            <Pressable
              onPress={() => simulatePosition('outside')}
              style={[styles.simButton, styles.simButtonOutside]}
            >
              <Text style={styles.simButtonText}>Simulasi Keluar (EXIT)</Text>
            </Pressable>
          </View>
        </View>

        <Text style={styles.hint}>
          Pemantauan berjalan di foreground selama halaman Peta terbuka. Pusat area dan radius tersimpan di AsyncStorage perangkat. Toleransi hysteresis (8–20m) mencegah alarm palsu akibat drift sinyal GPS.
        </Text>
      </InfoCard>

      {/* ============================================================== */}
      {/* BATTERY OPTIMIZATION & RESOURCE MANAGEMENT                    */}
      {/* ============================================================== */}
      <InfoCard title="Location Battery Optimization" badge="Week 11 • Battery Management">
        <Text style={styles.bodyText}>
          Penerapan teknik optimalisasi daya baterai perangkat saat menggunakan layanan geolokasi dan sensor GPS:
        </Text>

        <View style={styles.optimizationRow}>
          <Text style={styles.optimizationTitle}>1. Tingkat Akurasi Sensor</Text>
          <Text style={styles.optimizationValue}>Location.Accuracy.Balanced</Text>
        </View>
        <View style={styles.optimizationRow}>
          <Text style={styles.optimizationTitle}>2. Interval Waktu Pembaruan</Text>
          <Text style={styles.optimizationValue}>10 detik (min. 4–10 detik)</Text>
        </View>
        <View style={styles.optimizationRow}>
          <Text style={styles.optimizationTitle}>3. Jarak Minimum Pembaruan</Text>
          <Text style={styles.optimizationValue}>25 meter (min. 10–25 meter)</Text>
        </View>
        <View style={styles.optimizationRow}>
          <Text style={styles.optimizationTitle}>4. Filter Sinyal Rendah</Text>
          <Text style={styles.optimizationValue}>Akurasi &gt; 100m diabaikan</Text>
        </View>
        <View style={styles.optimizationRow}>
          <Text style={styles.optimizationTitle}>5. Buffer Toleransi (Hysteresis)</Text>
          <Text style={styles.optimizationValue}>8–20m (aktif: ±{getDefaultHysteresisMeters(geofenceRadius)}m)</Text>
        </View>
        <View style={styles.optimizationRow}>
          <Text style={styles.optimizationTitle}>6. Reverse Geocoding</Text>
          <Text style={styles.optimizationValue}>Cache ±11m + On-Demand</Text>
        </View>
        <View style={styles.optimizationRow}>
          <Text style={styles.optimizationTitle}>7. Pembersihan Subscription</Text>
          <Text style={styles.optimizationValue}>remove() saat unmount / background</Text>
        </View>

        {/* Perbandingan Foreground vs Background Tracking */}
        <View style={styles.trackingComparisonBox}>
          <Text style={styles.comparisonHeading}>Perbedaan Foreground vs Background Tracking</Text>
          <View style={styles.comparisonItem}>
            <Text style={styles.comparisonType}>• Foreground Tracking (Dipakai di Praktikum TemuBarang):</Text>
            <Text style={styles.comparisonDesc}>
              Sensor lokasi hanya berjalan aktif saat aplikasi dibuka di layar. Menggunakan izin standard <Text style={styles.rgBold}>requestForegroundPermissionsAsync</Text>. Sangat hemat baterai karena listener langsung dilepas saat berpindah halaman atau aplikasi diminimalkan. Sepenuhnya kompatibel dengan Expo Go.
            </Text>
          </View>
          <View style={styles.comparisonItem}>
            <Text style={styles.comparisonType}>• Background Tracking (Penjelasan Materi):</Text>
            <Text style={styles.comparisonDesc}>
              Memerlukan native background service (<Text style={styles.rgBold}>TaskManager</Text>) dan izin invasif <Text style={styles.rgBold}>ACCESS_BACKGROUND_LOCATION</Text>. Menguras baterai jika interval terlalu rapat karena CPU terus terjaga (wake-lock). Berisiko ditolak oleh sistem operasi / app store jika tidak ada urgensi navigasi/keamanan darurat.
            </Text>
          </View>
        </View>
      </InfoCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { paddingBottom: 32, paddingTop: 2 },
  heading: { fontSize: 24, fontWeight: '900', color: theme.colors.text, marginBottom: 5, letterSpacing: -0.5 },
  description: { color: theme.colors.textMuted, fontSize: 12, lineHeight: 19, marginBottom: 15 },
  card: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: theme.colors.border, borderRadius: 18, padding: 15, marginBottom: 14, shadowColor: '#17365D', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.05, shadowRadius: 10, elevation: 2 },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  cardTitle: { color: theme.colors.text, fontSize: 14, fontWeight: '900', letterSpacing: -0.15 },
  cardBadge: { backgroundColor: theme.colors.primarySoft, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 10 },
  cardBadgeText: { color: theme.colors.primary, fontSize: 10, fontWeight: '800' },
  bodyText: { color: '#596A80', fontSize: 11, lineHeight: 18, marginBottom: 8 },
  muted: { color: '#7C899B', fontSize: 11, lineHeight: 18, marginVertical: 6 },

  // Filter chips
  filterChipRow: { flexDirection: 'row', gap: 8, marginBottom: 9 },
  filterChip: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 11, paddingVertical: 7, borderRadius: 10, backgroundColor: '#F1F5F9', borderWidth: 1, borderColor: '#E2E8F0' },
  filterChipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  filterDot: { width: 7, height: 7, borderRadius: 4, marginRight: 6 },
  filterChipText: { fontSize: 11, fontWeight: '700', color: '#475569' },
  filterChipTextActive: { color: '#FFFFFF' },

  // Map Frame & MapView
  mapFrame: { height: 320, overflow: 'hidden', borderRadius: 16, borderWidth: 1, borderColor: '#DFE7F0', position: 'relative' },
  map: { width: '100%', height: '100%' },
  mapLoadingOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(248, 250, 252, 0.85)', alignItems: 'center', justifyContent: 'center', zIndex: 10 },
  mapLoadingText: { color: '#475569', fontSize: 11, fontWeight: '700', marginTop: 8 },

  // Map HUD
  mapHud: { position: 'absolute', top: 10, left: 10, zIndex: 5 },
  hudBadge: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(15, 23, 42, 0.78)', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 },
  hudText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700', fontVariant: ['tabular-nums'] },

  // Map Floating Controls
  mapControlsOverlay: { position: 'absolute', right: 10, top: 10, gap: 6, zIndex: 5 },
  mapControlBtn: { width: 36, height: 36, borderRadius: 10, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.15, shadowRadius: 4, elevation: 3, borderWidth: 1, borderColor: '#E2E8F0' },
  mapControlBtnActive: { backgroundColor: '#EFF6FF', borderColor: theme.colors.primary },
  controlBtnText: { fontSize: 11, fontWeight: '900', color: '#4B5563' },
  controlBtnTextActive: { color: theme.colors.primary },

  // Callout
  calloutBox: { width: 190, padding: 4 },
  calloutTitle: { fontSize: 12, fontWeight: '800', color: theme.colors.text, marginBottom: 2 },
  calloutDesc: { fontSize: 10, color: '#475569', lineHeight: 14 },
  calloutCoords: { fontSize: 9, color: '#94A3B8', marginTop: 3, fontVariant: ['tabular-nums'] },
  calloutActionText: { fontSize: 10, color: theme.colors.primary, fontWeight: '800', marginTop: 4 },

  // Legend
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 10, alignItems: 'center' },
  legendItem: { flexDirection: 'row', alignItems: 'center' },
  legendDot: { width: 8, height: 8, borderRadius: 4, marginRight: 5 },
  legendText: { color: '#53647A', fontSize: 10, fontWeight: '700' },

  // Selected Marker Card
  selectedMarkerCard: { backgroundColor: '#F8FAFC', borderRadius: 14, borderWidth: 1, borderColor: '#E2E8F0', padding: 13, marginTop: 12 },
  selectedMarkerHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  markerBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  markerBadgeText: { fontSize: 10, fontWeight: '800' },
  closeMarkerBtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#E2E8F0', alignItems: 'center', justifyContent: 'center' },
  selectedMarkerTitle: { fontSize: 15, fontWeight: '900', color: theme.colors.text, marginBottom: 3 },
  selectedMarkerCategory: { fontSize: 11, color: '#64748B', fontWeight: '600', marginBottom: 8 },
  selectedCoordsBox: { flexDirection: 'row', backgroundColor: '#FFFFFF', borderRadius: 10, borderWidth: 1, borderColor: '#E2E8F0', padding: 8, marginVertical: 6 },
  coordCol: { flex: 1, alignItems: 'center' },
  coordDivider: { width: 1, backgroundColor: '#E2E8F0', marginVertical: 2 },
  coordLabel: { fontSize: 9, fontWeight: '800', color: '#94A3B8', textTransform: 'uppercase' },
  coordVal: { fontSize: 12, fontWeight: '900', color: theme.colors.text, fontVariant: ['tabular-nums'], marginTop: 1 },
  selectedMarkerAddress: { fontSize: 11, color: theme.colors.primaryDark, lineHeight: 17, marginTop: 4 },
  selectedMarkerAccuracy: { fontSize: 10, color: '#64748B', marginTop: 3 },
  selectedMarkerActions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  markerActionSecondary: { flex: 1, minHeight: 40, borderRadius: 10, borderWidth: 1, borderColor: '#CBD5E1', backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  markerActionSecondaryText: { color: theme.colors.primary, fontSize: 11, fontWeight: '800' },
  markerActionPrimary: { flex: 1.4, minHeight: 40, borderRadius: 10, backgroundColor: theme.colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  markerActionPrimaryText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },

  // Empty Selection Hint
  emptySelectionBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F8FAFC', borderRadius: 11, borderWidth: 1, borderColor: '#EDF2F7', padding: 10, marginTop: 10 },
  emptySelectionText: { flex: 1, color: '#64748B', fontSize: 10.5, lineHeight: 16 },

  // Coordinate display
  coordinateBox: { backgroundColor: '#F7FAFE', borderRadius: 13, padding: 12, marginVertical: 8, borderWidth: 1, borderColor: '#E7EDF5' },
  coordinateGrid: { flexDirection: 'row', marginBottom: 6 },
  coordinateLabel: { color: '#8290A3', fontSize: 10, fontWeight: '800', marginTop: 4 },
  coordinateValue: { color: theme.colors.text, fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  addressText: { color: theme.colors.primary, fontSize: 11, lineHeight: 18, marginTop: 8 },

  // Buttons
  button: { minHeight: 46, borderRadius: 12, backgroundColor: theme.colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 10, marginTop: 8 },
  buttonInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  buttonIcon: { marginRight: 6 },
  buttonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800', textAlign: 'center' },
  secondaryButton: { backgroundColor: theme.colors.primarySoft, borderWidth: 1, borderColor: '#D6E4F7' },
  secondaryButtonText: { color: theme.colors.primary },
  disabledButton: { opacity: 0.5 },
  gpsActionRow: { gap: 4, marginTop: 4 },
  spinner: { marginTop: 8 },

  // Errors & Alerts
  errorBox: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: theme.colors.dangerSoft, borderRadius: 10, padding: 10, marginVertical: 6 },
  errorText: { color: theme.colors.danger, fontSize: 11, fontWeight: '700', lineHeight: 16 },
  fallbackHintText: { color: '#64748B', fontSize: 10.5, lineHeight: 15, marginTop: 4 },
  successText: { color: theme.colors.success, fontSize: 11, lineHeight: 18, marginTop: 7, backgroundColor: theme.colors.successSoft, padding: 9, borderRadius: 10 },
  hint: { color: '#8390A2', fontSize: 10, lineHeight: 17, marginTop: 7 },

  // Reverse Geocoding UI (Task 3)
  label: { color: '#53647A', fontSize: 11, fontWeight: '800', marginTop: 8, marginBottom: 6 },
  presetChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 8 },
  presetChip: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F1F5F9', borderWidth: 1, borderColor: '#E2E8F0', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  presetChipText: { fontSize: 10.5, fontWeight: '700', color: theme.colors.primaryDark },
  rgInputRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  rgInputCol: { flex: 1 },
  inputMiniLabel: { fontSize: 9.5, fontWeight: '800', color: '#64748B', marginBottom: 3 },
  rgTextInput: { backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, paddingHorizontal: 11, paddingVertical: 8, fontSize: 12, color: theme.colors.text, fontWeight: '700' },
  loadingBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', padding: 10, gap: 8, backgroundColor: '#F8FAFC', borderRadius: 10, marginTop: 8 },
  loadingBoxText: { fontSize: 11, color: '#64748B', fontWeight: '600' },
  rgResultCard: { backgroundColor: '#F8FAFC', borderRadius: 13, borderWidth: 1, borderColor: '#E2E8F0', padding: 12, marginTop: 9 },
  rgResultHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  rgResultTitle: { fontSize: 12, fontWeight: '900', color: theme.colors.success, flex: 1 },
  rgCacheBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 7 },
  rgCacheHit: { backgroundColor: '#DCFCE7', borderWidth: 1, borderColor: '#86EFAC' },
  rgCacheLive: { backgroundColor: '#DBEAFE', borderWidth: 1, borderColor: '#93C5FD' },
  rgCacheBadgeText: { fontSize: 9.5, fontWeight: '800' },
  rgCacheHitText: { color: '#166534' },
  rgCacheLiveText: { color: '#1D4ED8' },
  rgResultAddress: { fontSize: 13, fontWeight: '800', color: theme.colors.text, lineHeight: 19, marginBottom: 8 },
  rgDetailsBox: { backgroundColor: '#FFFFFF', borderRadius: 9, borderWidth: 1, borderColor: '#E2E8F0', padding: 9, marginBottom: 8 },
  rgDetailRow: { fontSize: 10.5, color: '#475569', lineHeight: 16 },
  rgBold: { fontWeight: '800', color: theme.colors.text },

  // Geofence Task 3
  campusPresetRow: { gap: 6, marginBottom: 8 },
  campusPresetChip: { backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 11, padding: 9 },
  campusPresetChipActive: { backgroundColor: '#F3E8FF', borderColor: theme.colors.violet },
  campusPresetTitle: { fontSize: 11.5, fontWeight: '800', color: theme.colors.text },
  campusPresetTitleActive: { color: theme.colors.violet },
  campusPresetDesc: { fontSize: 10, color: '#64748B', marginTop: 1 },
  campusPresetDescActive: { color: '#6B21A8' },
  radiusRow: { flexDirection: 'row', gap: 8, marginBottom: 7 },
  radiusChip: { flex: 1, minHeight: 42, borderRadius: 11, borderWidth: 1, borderColor: '#DFE7F0', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  radiusChipSelected: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  radiusText: { color: '#53647A', fontWeight: '800', fontSize: 11 },
  radiusTextSelected: { color: '#FFFFFF' },
  geofenceInfo: { backgroundColor: theme.colors.violetSoft, borderRadius: 13, borderWidth: 1, borderColor: '#E4DDF4', padding: 12, marginTop: 8 },
  geofenceInfoHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  geofenceAreaName: { fontSize: 13, fontWeight: '900', color: theme.colors.violet, flex: 1, marginRight: 8 },
  geofenceStatusBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 7 },
  badgeInside: { backgroundColor: '#DCFCE7', borderWidth: 1, borderColor: '#86EFAC' },
  badgeOutside: { backgroundColor: '#FEE2E2', borderWidth: 1, borderColor: '#FCA5A5' },
  badgeIdle: { backgroundColor: '#E2E8F0', borderWidth: 1, borderColor: '#CBD5E1' },
  geofenceStatusText: { fontSize: 9.5, fontWeight: '900' },
  textInside: { color: '#16A34A' },
  textOutside: { color: '#DC2626' },
  textIdle: { color: '#64748B' },
  distanceText: { fontSize: 11, color: theme.colors.violet, marginTop: 4 },
  centerAddressBtn: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', marginTop: 8, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#DDD6FE' },
  centerAddressBtnText: { fontSize: 10.5, fontWeight: '800', color: theme.colors.violet },
  eventText: { color: '#8D5B19', fontSize: 11, fontWeight: '700', marginTop: 6 },
  historyBox: { backgroundColor: '#FFFBEB', borderRadius: 10, borderWidth: 1, borderColor: '#FDE68A', padding: 10, marginTop: 8 },
  historyTitle: { fontSize: 10.5, fontWeight: '800', color: '#92400E', marginBottom: 4 },
  historyItem: { fontSize: 10, color: '#78350F', lineHeight: 15 },

  // Simulation Card
  simulationCard: { backgroundColor: '#F1F5F9', borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0', padding: 11, marginTop: 12 },
  simulationHeader: { fontSize: 11.5, fontWeight: '800', color: '#334155', marginBottom: 3 },
  simulationNote: { fontSize: 10, color: '#64748B', lineHeight: 15, marginBottom: 8 },
  simulationBtnRow: { flexDirection: 'row', gap: 8 },
  simButton: { flex: 1, minHeight: 38, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  simButtonInside: { backgroundColor: '#16A34A' },
  simButtonOutside: { backgroundColor: '#DC2626' },
  simButtonText: { color: '#FFFFFF', fontSize: 10.5, fontWeight: '800', textAlign: 'center' },

  // Battery Optimization
  optimizationRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#F0F3F7' },
  optimizationTitle: { color: '#718096', fontSize: 11 },
  optimizationValue: { color: theme.colors.text, fontSize: 11, fontWeight: '800' },
  trackingComparisonBox: { backgroundColor: '#F8FAFC', borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0', padding: 12, marginTop: 12 },
  comparisonHeading: { fontSize: 12, fontWeight: '800', color: theme.colors.text, marginBottom: 8 },
  comparisonItem: { marginBottom: 8 },
  comparisonType: { fontSize: 11, fontWeight: '800', color: theme.colors.primaryDark, marginBottom: 2 },
  comparisonDesc: { fontSize: 10.5, color: '#596A80', lineHeight: 16 },
});
