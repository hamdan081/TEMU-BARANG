import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MapView, { Marker } from 'react-native-maps';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../theme';
import { getCurrentLocationWithAddress, reverseGeocodeCoordinates } from '../services/location';
import { hasValidCoordinates } from '../utils/locationMath';
import PressableScale from './ui/PressableScale';

const DEFAULT_REGION = {
  latitude: -7.9216,
  longitude: 112.5966,
  latitudeDelta: 0.015,
  longitudeDelta: 0.015,
};

export default function ReportLocationPicker({
  visible,
  initialCoordinate,
  initialAddress = '',
  initialAccuracy = null,
  onClose,
  onSelect,
}) {
  const mapRef = useRef(null);
  const geocodeSequence = useRef(0);
  const [coordinate, setCoordinate] = useState(null);
  const [region, setRegion] = useState(DEFAULT_REGION);
  const [address, setAddress] = useState('');
  const [resolving, setResolving] = useState(false);
  const [error, setError] = useState('');
  const [accuracy, setAccuracy] = useState(null);

  const validInitial = useMemo(
    () => hasValidCoordinates(initialCoordinate),
    [initialCoordinate?.latitude, initialCoordinate?.longitude]
  );

  useEffect(() => {
    if (!visible) {
      geocodeSequence.current += 1;
      setResolving(false);
      return;
    }
    const start = validInitial
      ? { latitude: Number(initialCoordinate.latitude), longitude: Number(initialCoordinate.longitude) }
      : { latitude: DEFAULT_REGION.latitude, longitude: DEFAULT_REGION.longitude };
    setCoordinate(validInitial ? start : null);
    setRegion({ ...start, latitudeDelta: 0.012, longitudeDelta: 0.012 });
    setAddress(validInitial ? initialAddress || '' : '');
    setAccuracy(validInitial && Number.isFinite(initialAccuracy) ? initialAccuracy : null);
    setError('');
    setResolving(false);
    if (validInitial && !initialAddress) {
      const sequence = ++geocodeSequence.current;
      setResolving(true);
      reverseGeocodeCoordinates(start)
        .then(res => {
          if (sequence !== geocodeSequence.current) return;
          setAddress(res.address || '');
          if (res.warning) setError(res.warning);
        })
        .catch(() => {
          if (sequence === geocodeSequence.current)
            setError('Alamat tidak dapat dimuat. Koordinat tetap dapat digunakan.');
        })
        .finally(() => {
          if (sequence === geocodeSequence.current) setResolving(false);
        });
    }
  }, [visible, validInitial, initialCoordinate?.latitude, initialCoordinate?.longitude, initialAddress, initialAccuracy]);

  const resolveAddress = async point => {
    const sequence = ++geocodeSequence.current;
    setResolving(true);
    setError('');
    try {
      const res = await reverseGeocodeCoordinates(point);
      if (sequence !== geocodeSequence.current) return;
      setAddress(res.address || '');
      if (res.warning) setError(res.warning);
    } catch {
      if (sequence !== geocodeSequence.current) return;
      setAddress('');
      setError('Alamat tidak dapat dimuat. Koordinat tetap dapat digunakan.');
    } finally {
      if (sequence === geocodeSequence.current) setResolving(false);
    }
  };

  const handleMapPress = event => {
    const point = event?.nativeEvent?.coordinate;
    if (!hasValidCoordinates(point)) return;
    const next = { latitude: Number(point.latitude), longitude: Number(point.longitude) };
    setCoordinate(next);
    setAccuracy(null);
    setRegion(current => ({ ...current, ...next }));
    resolveAddress(next);
  };

  const useDeviceLocation = async () => {
    const sequence = ++geocodeSequence.current;
    setResolving(true);
    setError('');
    try {
      const result = await getCurrentLocationWithAddress();
      if (sequence !== geocodeSequence.current) return;
      const next = { latitude: result.latitude, longitude: result.longitude };
      setCoordinate(next);
      setRegion({ ...next, latitudeDelta: 0.012, longitudeDelta: 0.012 });
      setAddress(result.address || '');
      setAccuracy(result.accuracy);
      mapRef.current?.animateToRegion({ ...next, latitudeDelta: 0.012, longitudeDelta: 0.012 }, 450);
      if (result.geocodingWarning) setError(result.geocodingWarning);
    } catch (locationError) {
      if (sequence === geocodeSequence.current)
        setError(locationError?.message || 'Lokasi perangkat tidak dapat diambil.');
    } finally {
      if (sequence === geocodeSequence.current) setResolving(false);
    }
  };

  const confirm = () => {
    if (!hasValidCoordinates(coordinate)) {
      setError('Pilih titik pada peta terlebih dahulu.');
      return;
    }
    const readableAddress =
      address || `Koordinat ${coordinate.latitude.toFixed(6)}, ${coordinate.longitude.toFixed(6)}`;
    geocodeSequence.current += 1;
    onSelect?.({
      latitude: coordinate.latitude,
      longitude: coordinate.longitude,
      accuracy,
      address,
      lokasi: readableAddress,
    });
    onClose?.();
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <View style={styles.headerCopy}>
            <Text style={styles.title}>Pilih di Peta</Text>
            <Text style={styles.subtitle}>
              Ketuk peta atau geser pin untuk menandai lokasi barang.
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Tutup pemilih lokasi"
            style={styles.closeButton}
          >
            <Ionicons name="close" size={22} color={theme.colors.textMuted} />
          </Pressable>
        </View>

        <View style={styles.mapFrame}>
          <MapView
            ref={mapRef}
            style={styles.map}
            region={region}
            onRegionChangeComplete={setRegion}
            onPress={handleMapPress}
            showsCompass
            showsScale
            toolbarEnabled
          >
            {hasValidCoordinates(coordinate) ? (
              <Marker
                coordinate={coordinate}
                draggable
                onDragEnd={event => handleMapPress({ nativeEvent: { coordinate: event.nativeEvent.coordinate } })}
                title="Lokasi Barang"
                description="Geser pin untuk menyesuaikan titik lokasi"
                pinColor={theme.colors.primary}
              />
            ) : null}
          </MapView>
        </View>

        <View style={styles.panel}>
          <View style={styles.panelHeader}>
            <Ionicons name="location" size={18} color={theme.colors.primary} />
            <Text style={styles.panelTitle}>Titik yang dipilih</Text>
            {resolving ? <ActivityIndicator size="small" color={theme.colors.primary} /> : null}
          </View>
          {hasValidCoordinates(coordinate) ? (
            <View style={styles.pointCard}>
              <Text style={styles.address}>
                {resolving
                  ? 'Mencari nama tempat...'
                  : address || 'Nama tempat belum tersedia; koordinat tetap tersimpan.'}
              </Text>
              <Text style={styles.coordinate}>
                {coordinate.latitude.toFixed(6)}, {coordinate.longitude.toFixed(6)}
                {Number.isFinite(accuracy) ? `  ·  ±${Math.round(accuracy)} m` : ''}
              </Text>
            </View>
          ) : (
            <Text style={styles.emptyHint}>Ketuk peta di atas untuk menandai titik lokasi.</Text>
          )}
          {!!error && (
            <Text accessibilityLiveRegion="polite" style={styles.error}>
              {error}
            </Text>
          )}
          <PressableScale
            onPress={useDeviceLocation}
            disabled={resolving}
            accessibilityRole="button"
            style={[styles.secondaryButton, resolving && styles.disabled]}
          >
            <Ionicons name="navigate-outline" size={17} color={theme.colors.primary} />
            <Text style={styles.secondaryText}>Pakai lokasi saya</Text>
          </PressableScale>
          <View style={styles.actions}>
            <PressableScale onPress={onClose} accessibilityRole="button" style={styles.cancelButton}>
              <Text style={styles.cancelText}>Batal</Text>
            </PressableScale>
            <PressableScale
              onPress={confirm}
              disabled={!hasValidCoordinates(coordinate) || resolving}
              accessibilityRole="button"
              style={[
                styles.confirmButton,
                (!hasValidCoordinates(coordinate) || resolving) && styles.disabled,
              ]}
            >
              <Text style={styles.confirmText}>Gunakan titik ini</Text>
            </PressableScale>
          </View>
          <Text style={styles.privacyNote}>
            Pilih area umum kampus (gedung, perpustakaan, kantin). Hindari alamat rumah pribadi.
          </Text>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  header: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerCopy: { flex: 1 },
  title: { ...theme.type.h1, color: theme.colors.text },
  subtitle: { ...theme.type.bodySm, color: theme.colors.textMuted, marginTop: 3 },
  closeButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: theme.colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapFrame: {
    flex: 1,
    marginHorizontal: 16,
    overflow: 'hidden',
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  map: { flex: 1 },
  panel: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 18,
    marginTop: 12,
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    gap: 10,
  },
  panelHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  panelTitle: { ...theme.type.h3, color: theme.colors.text, flex: 1 },
  pointCard: {
    backgroundColor: theme.colors.primarySoft,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.primaryBorder,
    padding: 12,
    gap: 4,
  },
  address: { ...theme.type.bodySm, fontWeight: '600', color: theme.colors.text },
  coordinate: { ...theme.type.caption, color: theme.colors.textMuted },
  emptyHint: { ...theme.type.bodySm, color: theme.colors.textMuted },
  error: {
    color: theme.colors.danger,
    backgroundColor: theme.colors.dangerSoft,
    padding: 10,
    borderRadius: theme.radius.sm,
    fontSize: 13,
    lineHeight: 18,
  },
  secondaryButton: {
    minHeight: 48,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.primaryBorder,
    backgroundColor: theme.colors.primarySoft,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { color: theme.colors.primary, fontWeight: '700', fontSize: 14 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 2 },
  cancelButton: {
    flex: 1,
    minHeight: theme.size.button,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
  },
  cancelText: { color: theme.colors.textMuted, fontWeight: '700', fontSize: 15 },
  confirmButton: {
    flex: 1.5,
    minHeight: theme.size.button,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmText: { color: theme.colors.onPrimary, fontWeight: '700', fontSize: 15 },
  disabled: { opacity: 0.5 },
  privacyNote: {
    color: theme.colors.textMuted,
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
  },
});
