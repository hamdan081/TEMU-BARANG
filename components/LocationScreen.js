import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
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
  calculateBoundingRegion,
  calculateGeofenceTransition,
  CAMPUS_PRESETS,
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
  parseGeofenceSettings,
  serializeGeofenceSettings,
} from '../utils/locationMath';
import { theme } from '../theme';
import PressableScale from './ui/PressableScale';
import Collapsible from './ui/Collapsible';

const UMM_CENTER = {
  latitude: -7.9216,
  longitude: 112.5966,
};
const DEFAULT_CAMPUS_CENTER = UMM_CENTER;

const UMM_PRESETS = [
  {
    id: 'umm-kampus3',
    name: 'UMM Kampus III (Tlogomas)',
    description: 'Jl. Raya Tlogomas No. 246, Malang',
    latitude: -7.9216,
    longitude: 112.5966,
    radius: 300,
  },
  {
    id: 'umm-gkb',
    name: 'GKB 1–4 UMM',
    description: 'Gedung Kuliah Bersama UMM Kampus III',
    latitude: -7.9211,
    longitude: 112.5955,
    radius: 150,
  },
  {
    id: 'umm-perpus',
    name: 'Perpustakaan Pusat UMM',
    description: 'Area Perpustakaan & Masjid AR Fachruddin',
    latitude: -7.9222,
    longitude: 112.5969,
    radius: 150,
  },
  {
    id: 'umm-dome',
    name: 'UMM Dome & Helipad',
    description: 'Area Parkir & UMM Dome Kampus III',
    latitude: -7.9207,
    longitude: 112.5983,
    radius: 300,
  },
];

const ALL_CAMPUS_PRESETS = [...UMM_PRESETS, ...CAMPUS_PRESETS];

const FALLBACK_REGION = {
  // Titik awal peta diarahkan ke UMM Kampus III (-7.9216, 112.5966).
  latitude: UMM_CENTER.latitude,
  longitude: UMM_CENTER.longitude,
  latitudeDelta: 0.015,
  longitudeDelta: 0.015,
};
const RADIUS_OPTIONS = GEOFENCE_RADIUS_OPTIONS;

function ActionButton({ title, onPress, disabled = false, secondary = false, icon = null }) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      onPress={onPress}
      disabled={disabled}
      style={[styles.button, secondary && styles.secondaryButton, disabled && styles.disabledButton]}
    >
      <View style={styles.buttonInner}>
        {icon && <Ionicons name={icon} size={16} color={secondary ? theme.colors.primary : '#FFFFFF'} style={styles.buttonIcon} />}
        <Text style={[styles.buttonText, secondary && styles.secondaryButtonText]}>{title}</Text>
      </View>
    </PressableScale>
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
        const message = error?.message || 'Lokasi perangkat tidak dapat diambil.';
        setLocationError(message);
        Alert.alert('Lokasi Tidak Tersedia', message);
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
        Alert.alert('GPS Tidak Aktif', 'Layanan GPS/lokasi pada perangkat tidak aktif. Mohon aktifkan GPS perangkat Anda terlebih dahulu.');
        return;
      }

      const permission = await Location.requestForegroundPermissionsAsync();
      if (!isMountedRef.current || sessionId !== trackingSessionRef.current) return;
      if (!permission.granted) {
        Alert.alert('Izin Lokasi Ditolak', 'Izin lokasi diperlukan untuk memantau area. Izinkan TemuBarang mengakses lokasi saat aplikasi digunakan.');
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
      {/* ============================================================== */}
      {/* KARTU UTAMA: PETA INTERAKTIF (TANPA JUDUL GANDA)               */}
      {/* ============================================================== */}
      <View style={styles.card}>
        <View style={styles.mapTopRow}>
          <View style={[styles.filterChipRow, { marginBottom: 0, flex: 1 }]}>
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
                  title="Lokasi Saya"
                  description={currentLocation.address || 'Posisi perangkat saat ini'}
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
                      <Text style={styles.calloutTitle}>Lokasi Saya</Text>
                      <Text style={styles.calloutDesc}>{currentLocation.address || 'Posisi perangkat saat ini'}</Text>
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
                  description={`${isLost ? 'Barang Hilang' : 'Barang Ditemukan'} • ${item.lokasi || ''}`}
                  pinColor={pinColor}
                  onPress={() => handleSelectMarker(item)}
                >
                  <Callout onPress={() => {
                    handleSelectMarker(item);
                    onSelectItem?.(item);
                  }}>
                    <View style={styles.calloutBox}>
                      <Text style={styles.calloutTitle}>{item.nama}</Text>
                      <Text style={styles.calloutDesc}>{item.lokasi || 'Lokasi kejadian'}</Text>
                      <Text style={styles.calloutActionText}>Ketuk untuk buka detail →</Text>
                    </View>
                  </Callout>
                </Marker>
              );
            })}

            {/* Marker & Radius Area Pantau (Task 3) */}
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
                  title={`Area pantau: ${geofenceName}`}
                  description={`Radius ${geofenceRadius}m${geofenceCenterAddress ? ` • ${geofenceCenterAddress}` : ''}`}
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

          {/* Indikator ringkas sudut pandang 3D (tanpa koordinat mentah di atas peta) */}
          {is3D && (
            <View style={styles.mapHud}>
              <View style={styles.hudBadge}>
                <Ionicons name="cube-outline" size={13} color="#FFFFFF" style={{ marginRight: 4 }} />
                <Text style={styles.hudText}>Mode 3D</Text>
              </View>
            </View>
          )}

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
            <Text style={styles.legendText}>Area pantau ({geofenceRadius}m)</Text>
          </View>
        </View>

        {/* KARTU INFORMASI MARKER TERPILIH (TANPA KOORDINAT MENTAH) */}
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
                  {selectedMarker.type === 'geofence'
                    ? 'Area Pantau'
                    : selectedInfo?.typeLabel || 'Titik Laporan'}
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

            <View style={styles.markerAddressRow}>
              <Ionicons name="location-outline" size={15} color={theme.colors.primaryDark} />
              <Text style={styles.selectedMarkerAddress}>
                {selectedInfo?.address || selectedMarker.lokasi || 'Lokasi ditandai pada peta kampus'}
              </Text>
            </View>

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
                <Text style={styles.markerActionSecondaryText}>Pusatkan Peta</Text>
              </Pressable>
              {selectedMarker.type !== 'user' && selectedMarker.type !== 'geofence' && (
                <Pressable
                  onPress={() => onSelectItem?.(selectedMarker)}
                  style={styles.markerActionPrimary}
                  accessibilityRole="button"
                >
                  <Text style={styles.markerActionPrimaryText}>Buka Detail →</Text>
                </Pressable>
              )}
            </View>
          </View>
        ) : filteredItems.length === 0 ? (
          <View style={styles.emptySelectionBox}>
            <Ionicons name="map-outline" size={20} color={theme.colors.primary} style={{ marginRight: 9 }} />
            <Text style={styles.emptySelectionText}>
              Belum ada laporan dengan titik GPS. Kamu bisa tambahkan titik lokasi saat membuat laporan.
            </Text>
          </View>
        ) : (
          <View style={styles.emptySelectionBox}>
            <Ionicons name="information-circle-outline" size={18} color={theme.colors.textMuted} style={{ marginRight: 7 }} />
            <Text style={styles.emptySelectionText}>
              Ketuk salah satu pin di peta untuk melihat ringkasan dan membuka detail laporan.
            </Text>
          </View>
        )}
      </View>

      {/* ============================================================== */}
      {/* BAR RINGKAS: LOKASI SAYA                                       */}
      {/* ============================================================== */}
      <View style={styles.quickGpsCard}>
        <View style={styles.quickGpsHeader}>
          <View style={styles.quickGpsIconWrap}>
            <Ionicons name="navigate" size={18} color={theme.colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.quickGpsTitle}>Lokasi Saya</Text>
            <Text style={styles.quickGpsSub} numberOfLines={2}>
              {currentLocation
                ? `${currentLocation.address || 'Posisi GPS berhasil ditemukan'} (${formatAccuracy(currentLocation.accuracy)})`
                : 'Cek posisimu di sekitar kampus pada peta'}
            </Text>
          </View>
        </View>

        {locationError ? (
          <View style={styles.errorBox}>
            <Ionicons name="warning-outline" size={16} color={theme.colors.danger} style={{ marginRight: 6 }} />
            <Text style={styles.errorText}>{locationError}</Text>
          </View>
        ) : null}

        <View style={styles.quickGpsActions}>
          <PressableScale
            onPress={captureCurrentLocation}
            disabled={locationLoading}
            accessibilityRole="button"
            style={[styles.quickGpsPrimaryBtn, locationLoading && styles.disabledButton]}
          >
            {locationLoading ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="navigate-outline" size={16} color="#FFFFFF" />
            )}
            <Text style={styles.quickGpsPrimaryText}>
              {locationLoading
                ? 'Mencari posisi...'
                : currentLocation
                ? 'Perbarui Lokasi'
                : 'Ambil Lokasi Saya'}
            </Text>
          </PressableScale>

          {hasValidCoordinates(currentLocation) && (
            <PressableScale
              onPress={centerToGPS}
              accessibilityRole="button"
              style={styles.quickGpsSecondaryBtn}
            >
              <Ionicons name="locate-outline" size={16} color={theme.colors.primary} />
              <Text style={styles.quickGpsSecondaryText}>Pusatkan</Text>
            </PressableScale>
          )}
        </View>
      </View>

      {/* ============================================================== */}
      {/* ACCORDION 1 (TERTUTUP DEFAULT): PANTAU AREA KAMPUS             */}
      {/* ============================================================== */}
      <Collapsible
        title="Pantau Area Kampus"
        subtitle={
          tracking
            ? `Aktif memantau ${geofenceName} (${geofenceRadius} m)`
            : `Zona ${geofenceName} (${geofenceRadius} m) · ketuk untuk atur`
        }
        icon="radio-outline"
      >
        <Text style={styles.bodyText}>
          Dapatkan pemberitahuan saat kamu masuk atau keluar zona kampus terpilih (radius 150 m, 300 m, atau 500 m).
        </Text>

        <Text style={styles.label}>Zona kampus:</Text>
        <View style={styles.campusPresetRow}>
          {ALL_CAMPUS_PRESETS.map(preset => {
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
          title="Jadikan lokasi saya pusat area"
          onPress={setCenterToCurrentLocation}
          secondary
          disabled={!hasValidCoordinates(currentLocation)}
          icon="navigate-outline"
        />

        <Text style={styles.label}>Radius pantauan:</Text>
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
                    : 'SIAGA'}
                </Text>
              </View>
            </View>

            <Text style={styles.bodyText}>
              Alamat pusat: {geofenceCenterAddressLoading ? 'Memuat alamat...' : geofenceCenterAddress || 'Ketuk tombol di bawah untuk memuat alamat'}
            </Text>
            <Text style={styles.bodyText}>
              Radius: {geofenceRadius} m · Toleransi batas: ±{getDefaultHysteresisMeters(geofenceRadius)} m
            </Text>
            {currentDistance !== null ? (
              <Text style={styles.distanceText}>
                Jarak ke pusat: <Text style={styles.rgBold}>{Math.round(currentDistance)} meter</Text>
              </Text>
            ) : (
              <Text style={styles.distanceText}>Ambil Lokasi Saya untuk menghitung jarak ke pusat area.</Text>
            )}
            <Pressable
              onPress={() => resolveGeofenceCenterAddress(geofenceCenter)}
              disabled={geofenceCenterAddressLoading}
              style={styles.centerAddressBtn}
              accessibilityRole="button"
            >
              <Ionicons name="location-outline" size={14} color={theme.colors.violet} style={{ marginRight: 5 }} />
              <Text style={styles.centerAddressBtnText}>
                {geofenceCenterAddressLoading ? 'Memuat alamat...' : 'Muat alamat pusat'}
              </Text>
            </Pressable>
          </View>
        ) : (
          <Text style={styles.muted}>Pusat area belum ditentukan. Pilih zona kampus di atas atau tekan lama titik pada peta.</Text>
        )}

        {geofenceMessage ? <Text style={styles.successText}>{geofenceMessage}</Text> : null}
        {lastEvent ? <Text style={styles.eventText}>Peristiwa terakhir: {lastEvent}</Text> : null}

        {eventHistory.length > 0 && (
          <View style={styles.historyBox}>
            <Text style={styles.historyTitle}>Riwayat pantauan area:</Text>
            {eventHistory.map((h, idx) => (
              <Text key={`log-${idx}`} style={styles.historyItem}>• {h}</Text>
            ))}
          </View>
        )}

        <ActionButton
          title={tracking ? 'Hentikan pemantauan' : 'Mulai pantau area'}
          onPress={() => (tracking ? stopTracking() : startTracking())}
          disabled={locationLoading}
          secondary={tracking}
          icon={tracking ? 'stop-circle-outline' : 'play-circle-outline'}
        />

        <Text style={styles.hint}>
          Pemantauan aktif selama layar Peta dibuka. Pusat dan radius area tersimpan otomatis di perangkat.
        </Text>
      </Collapsible>

      {/* ============================================================== */}
      {/* ACCORDION 2: INFO TEKNIS (KOORDINAT MENTAH, GEOCODE, SIMULASI) */}
      {/* ============================================================== */}
      <Collapsible
        title="Info Teknis (Demo Praktikum)"
        subtitle="Koordinat GPS mentah, Alamat dari Koordinat, simulasi, & hemat baterai"
        icon="flask-outline"
      >
        <InfoCard title="Koordinat GPS Mentah (Task 1 & 2)" badge="Telemetry">
          <View style={styles.coordinateBox}>
            <Text style={styles.coordinateLabel}>Tengah Kamera Peta</Text>
            <Text style={styles.coordinateValue}>
              {formatCoordinate(cameraCenter.latitude)}, {formatCoordinate(cameraCenter.longitude)} (Zoom ~{currentZoom})
            </Text>
            <Text style={styles.coordinateLabel}>Lokasi GPS Perangkat</Text>
            <Text style={styles.coordinateValue}>
              {currentLocation
                ? `${formatCoordinate(currentLocation.latitude)}, ${formatCoordinate(currentLocation.longitude)} · ${formatAccuracy(currentLocation.accuracy)}`
                : 'Belum diambil'}
            </Text>
            {geofenceCenter && (
              <>
                <Text style={styles.coordinateLabel}>Pusat Area Pantau ({geofenceName})</Text>
                <Text style={styles.coordinateValue}>
                  {formatCoordinate(geofenceCenter.latitude)}, {formatCoordinate(geofenceCenter.longitude)}
                </Text>
              </>
            )}
            {selectedInfo && (
              <>
                <Text style={styles.coordinateLabel}>Pin Terpilih ({selectedInfo.title})</Text>
                <Text style={styles.coordinateValue}>
                  {selectedInfo.latitude}, {selectedInfo.longitude}
                </Text>
              </>
            )}
          </View>
        </InfoCard>
        <InfoCard title="Alamat dari Koordinat" badge="Cached · On-Demand">
          <Text style={styles.bodyText}>
            Ubah koordinat Latitude dan Longitude menjadi alamat lengkap menggunakan Location.reverseGeocodeAsync dengan cache koordinat.
          </Text>

          <Text style={styles.label}>Sumber koordinat:</Text>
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
            title={rgLoading ? 'Mencari alamat...' : 'Cari alamat koordinat'}
            onPress={() => executeReverseGeocode()}
            disabled={rgLoading}
            icon="search-outline"
          />

          <Text style={styles.hint}>
            Cache Geocoding: {rgCacheStats.size} titik tersimpan · {rgCacheStats.hits} cache hit.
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
                <Text style={styles.rgResultTitle}>Alamat ditemukan</Text>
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
                title="Jadikan pusat area pantauan"
                onPress={applyRgAsGeofenceCenter}
                secondary
                icon="radio-outline"
              />
              {rgResult.fromCache && (
                <ActionButton
                  title="Segarkan alamat langsung (tanpa cache)"
                  onPress={() => executeReverseGeocode(rgResult.latitude, rgResult.longitude, { forceRefresh: true })}
                  secondary
                  icon="refresh-outline"
                />
              )}
            </View>
          )}
        </InfoCard>

        <InfoCard title="Simulasi Masuk / Keluar Area" badge="Uji Geofence">
          <Text style={styles.bodyText}>
            Uji deteksi peristiwa Masuk (ENTER) dan Keluar (EXIT) secara instan menggunakan rumus Haversine tanpa berpindah lokasi fisik.
          </Text>
          <View style={styles.simulationBtnRow}>
            <PressableScale
              onPress={() => simulatePosition('inside')}
              style={[styles.simButton, styles.simButtonInside]}
            >
              <Text style={styles.simButtonText}>Simulasi Masuk (ENTER)</Text>
            </PressableScale>
            <PressableScale
              onPress={() => simulatePosition('outside')}
              style={[styles.simButton, styles.simButtonOutside]}
            >
              <Text style={styles.simButtonText}>Simulasi Keluar (EXIT)</Text>
            </PressableScale>
          </View>
        </InfoCard>

        <InfoCard title="Hemat Baterai (Info Teknis)" badge="Week 11">
          <Text style={styles.bodyText}>
            Strategi penghematan daya saat menggunakan sensor GPS dan geolokasi:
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

          <View style={styles.trackingComparisonBox}>
            <Text style={styles.comparisonHeading}>Perbedaan Foreground vs Background Tracking</Text>
            <View style={styles.comparisonItem}>
              <Text style={styles.comparisonType}>• Foreground Tracking (Dipakai di TemuBarang):</Text>
              <Text style={styles.comparisonDesc}>
                Sensor lokasi hanya aktif saat layar dibuka (<Text style={styles.rgBold}>requestForegroundPermissionsAsync</Text>). Hemat baterai karena listener dilepas otomatis saat berpindah layar atau aplikasi diminimalkan.
              </Text>
            </View>
            <View style={styles.comparisonItem}>
              <Text style={styles.comparisonType}>• Background Tracking (Penjelasan Materi):</Text>
              <Text style={styles.comparisonDesc}>
                Memerlukan background service (<Text style={styles.rgBold}>TaskManager</Text>) dan izin <Text style={styles.rgBold}>ACCESS_BACKGROUND_LOCATION</Text>. Menguras baterai karena CPU terus terjaga.
              </Text>
            </View>
          </View>
        </InfoCard>
      </Collapsible>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { paddingBottom: 32, paddingTop: 2 },
  heading: { ...theme.type.h1, color: theme.colors.text, marginBottom: 4 },
  description: { ...theme.type.bodySm, color: theme.colors.textMuted, marginBottom: 14 },
  card: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.lg, padding: 16, marginBottom: 14, ...theme.shadow.sm },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  cardTitle: { ...theme.type.h3, color: theme.colors.text },
  cardBadge: { backgroundColor: theme.colors.primarySoft, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  cardBadgeText: { color: theme.colors.primary, fontSize: 12, fontWeight: '700' },
  bodyText: { color: theme.colors.textMuted, fontSize: 13, lineHeight: 19, marginBottom: 8 },
  muted: { color: theme.colors.textMuted, fontSize: 13, lineHeight: 19, marginVertical: 6 },

  // Filter chips
  mapTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  filterChipRow: { flexDirection: 'row', gap: 8, marginBottom: 10, flexWrap: 'wrap' },
  filterChip: { flexDirection: 'row', alignItems: 'center', minHeight: 38, paddingHorizontal: 12, paddingVertical: 7, borderRadius: theme.radius.pill, backgroundColor: theme.colors.surfaceMuted, borderWidth: 1, borderColor: theme.colors.border },
  filterChipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  filterDot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  filterChipText: { fontSize: 13, fontWeight: '700', color: theme.colors.textMuted },
  filterChipTextActive: { color: '#FFFFFF' },

  // Map Frame & MapView
  mapFrame: { height: 365, overflow: 'hidden', borderRadius: theme.radius.lg, borderWidth: 1, borderColor: theme.colors.border, position: 'relative' },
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
  markerAddressRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 5, marginTop: 4 },
  selectedMarkerAddress: { flex: 1, fontSize: 13, color: theme.colors.text, lineHeight: 19 },
  selectedMarkerAccuracy: { fontSize: 12, color: theme.colors.textMuted, marginTop: 4 },
  selectedMarkerActions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  markerActionSecondary: { flex: 1, minHeight: 44, borderRadius: theme.radius.sm, borderWidth: 1, borderColor: theme.colors.primaryBorder, backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  markerActionSecondaryText: { color: theme.colors.primary, fontSize: 13, fontWeight: '700' },
  markerActionPrimary: { flex: 1.3, minHeight: 44, borderRadius: theme.radius.sm, backgroundColor: theme.colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  markerActionPrimaryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },

  // Empty Selection Hint
  emptySelectionBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.border, padding: 12, marginTop: 12 },
  emptySelectionText: { flex: 1, color: theme.colors.textMuted, fontSize: 13, lineHeight: 19 },

  // Quick GPS Bar
  quickGpsCard: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: theme.radius.lg, padding: 15, marginBottom: 12, ...theme.shadow.sm },
  quickGpsHeader: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 11 },
  quickGpsIconWrap: { width: 40, height: 40, borderRadius: 12, backgroundColor: theme.colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  quickGpsTitle: { ...theme.type.h3, color: theme.colors.text },
  quickGpsSub: { fontSize: 13, lineHeight: 18, color: theme.colors.textMuted, marginTop: 1 },
  quickGpsActions: { flexDirection: 'row', gap: 9 },
  quickGpsPrimaryBtn: { flex: 1, minHeight: 46, borderRadius: theme.radius.md, backgroundColor: theme.colors.primary, flexDirection: 'row', gap: 7, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  quickGpsPrimaryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  quickGpsSecondaryBtn: { minHeight: 46, borderRadius: theme.radius.md, backgroundColor: theme.colors.primarySoft, borderWidth: 1, borderColor: theme.colors.primaryBorder, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  quickGpsSecondaryText: { color: theme.colors.primary, fontSize: 14, fontWeight: '700' },

  // Coordinate display
  coordinateBox: { backgroundColor: '#F7FAFE', borderRadius: 13, padding: 12, marginVertical: 8, borderWidth: 1, borderColor: '#E7EDF5' },
  coordinateGrid: { flexDirection: 'row', marginBottom: 6 },
  coordinateLabel: { color: '#8290A3', fontSize: 10, fontWeight: '800', marginTop: 4 },
  coordinateValue: { color: theme.colors.text, fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  addressText: { color: theme.colors.primary, fontSize: 11, lineHeight: 18, marginTop: 8 },

  // Buttons
  button: { minHeight: 48, borderRadius: theme.radius.md, backgroundColor: theme.colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 11, marginTop: 8 },
  buttonInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  buttonIcon: { marginRight: 6 },
  buttonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', textAlign: 'center' },
  secondaryButton: { backgroundColor: theme.colors.primarySoft, borderWidth: 1, borderColor: theme.colors.primaryBorder },
  secondaryButtonText: { color: theme.colors.primary },
  disabledButton: { opacity: 0.5 },
  gpsActionRow: { gap: 4, marginTop: 4 },
  spinner: { marginTop: 8 },

  // Errors & Alerts
  errorBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.dangerSoft, borderRadius: 10, padding: 9, marginVertical: 6 },
  errorText: { flex: 1, color: theme.colors.danger, fontSize: 11, lineHeight: 16 },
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
