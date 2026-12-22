import React, { Children, forwardRef, isValidElement, useEffect, useImperativeHandle, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { theme } from '../theme';

const DEFAULT_WEB_CENTER = {
  latitude: -7.9216,
  longitude: 112.5966,
  latitudeDelta: 0.015,
  longitudeDelta: 0.015,
};

export function Marker() {
  return null;
}

export function Callout({ children }) {
  return <>{children}</>;
}

export function Circle() {
  return null;
}

function collectMarkers(children, list = []) {
  Children.forEach(children, child => {
    if (!isValidElement(child)) return;
    if (child.type === Marker || child.props?.coordinate) {
      list.push(child);
    } else if (child.props?.children) {
      collectMarkers(child.props.children, list);
    }
  });
  return list;
}

const MapView = forwardRef(function WebMapView(
  {
    style,
    region,
    initialRegion,
    onMapReady,
    onPress,
    onRegionChangeComplete,
    children,
  },
  ref
) {
  const [center, setCenter] = useState(
    () => region || initialRegion || DEFAULT_WEB_CENTER
  );

  useEffect(() => {
    if (region && Number.isFinite(Number(region.latitude)) && Number.isFinite(Number(region.longitude))) {
      setCenter(prev => ({
        ...prev,
        ...region,
        latitude: Number(region.latitude),
        longitude: Number(region.longitude),
      }));
    }
  }, [region?.latitude, region?.longitude, region?.latitudeDelta]);

  useEffect(() => {
    const timer = setTimeout(() => onMapReady?.(), 60);
    return () => clearTimeout(timer);
  }, []);

  useImperativeHandle(ref, () => ({
    getCamera: async () => {
      const d = Number(center?.latitudeDelta) || 0.015;
      const zoom = Math.min(19, Math.max(4, Math.round(Math.log(360 / d) / Math.LN2)));
      return {
        center: {
          latitude: Number(center?.latitude) || DEFAULT_WEB_CENTER.latitude,
          longitude: Number(center?.longitude) || DEFAULT_WEB_CENTER.longitude,
        },
        zoom,
        pitch: 0,
        heading: 0,
      };
    },
    animateCamera: (cam = {}) => {
      const nextLat = cam?.center?.latitude ?? center?.latitude ?? DEFAULT_WEB_CENTER.latitude;
      const nextLng = cam?.center?.longitude ?? center?.longitude ?? DEFAULT_WEB_CENTER.longitude;
      if (Number.isFinite(Number(nextLat)) && Number.isFinite(Number(nextLng))) {
        const delta = cam.zoom
          ? Math.max(0.002, Math.min(0.25, 360 / Math.pow(2, cam.zoom)))
          : center.latitudeDelta || 0.015;
        const next = {
          latitude: Number(nextLat),
          longitude: Number(nextLng),
          latitudeDelta: delta,
          longitudeDelta: delta,
        };
        setCenter(next);
        onRegionChangeComplete?.(next);
      }
    },
    animateToRegion: (reg = {}) => {
      if (Number.isFinite(Number(reg.latitude))) {
        const next = {
          latitude: Number(reg.latitude),
          longitude: Number(reg.longitude),
          latitudeDelta: Number(reg.latitudeDelta) || 0.015,
          longitudeDelta: Number(reg.longitudeDelta) || 0.015,
        };
        setCenter(next);
        onRegionChangeComplete?.(next);
      }
    },
    fitToCoordinates: (coords = []) => {
      const valid = Array.isArray(coords)
        ? coords.filter(c => Number.isFinite(Number(c?.latitude)) && Number.isFinite(Number(c?.longitude)))
        : [];
      if (valid.length > 0) {
        const lats = valid.map(c => Number(c.latitude));
        const lngs = valid.map(c => Number(c.longitude));
        const minLat = Math.min(...lats);
        const maxLat = Math.max(...lats);
        const minLng = Math.min(...lngs);
        const maxLng = Math.max(...lngs);
        const span = Math.max(0.012, (maxLat - minLat) * 1.4, (maxLng - minLng) * 1.4);
        const next = {
          latitude: (minLat + maxLat) / 2,
          longitude: (minLng + maxLng) / 2,
          latitudeDelta: span,
          longitudeDelta: span,
        };
        setCenter(next);
        onRegionChangeComplete?.(next);
      }
    },
  }));

  const markers = useMemo(() => collectMarkers(children, []), [children]);

  const lat = Number.isFinite(Number(center?.latitude)) ? Number(center.latitude) : DEFAULT_WEB_CENTER.latitude;
  const lng = Number.isFinite(Number(center?.longitude)) ? Number(center.longitude) : DEFAULT_WEB_CENTER.longitude;
  const delta = Math.max(0.003, Math.min(0.18, Number(center?.latitudeDelta) || 0.015));

  const bbox = `${(lng - delta).toFixed(5)}%2C${(lat - delta * 0.85).toFixed(5)}%2C${(lng + delta).toFixed(5)}%2C${(lat + delta * 0.85).toFixed(5)}`;
  const osmUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat.toFixed(6)}%2C${lng.toFixed(6)}`;

  const handlePickCenter = () => {
    onPress?.({ nativeEvent: { coordinate: { latitude: lat, longitude: lng } } });
  };

  return (
    <View style={[styles.container, style]}>
      {React.createElement('iframe', {
        title: 'Peta Kampus TemuBarang',
        src: osmUrl,
        style: {
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          width: '100%',
          height: '100%',
          border: 0,
          display: 'block',
        },
        loading: 'lazy',
      })}

      {Boolean(onPress) && (
        <View style={styles.topLeftBar}>
          <Pressable onPress={handlePickCenter} style={styles.pickBtn}>
            <Text style={styles.pickBtnText}>Pilih Titik Tengah Peta Ini</Text>
          </Pressable>
        </View>
      )}

      {markers.length > 0 && (
        <View style={styles.markerStripWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.markerStrip}
          >
            {markers.map((m, idx) => {
              const c = m.props?.coordinate;
              const pinColor = m.props?.pinColor || theme.colors.primary;
              const label = m.props?.title || `Titik #${idx + 1}`;
              return (
                <Pressable
                  key={m.key || idx}
                  onPress={() => {
                    if (c && Number.isFinite(Number(c.latitude))) {
                      const next = {
                        latitude: Number(c.latitude),
                        longitude: Number(c.longitude),
                        latitudeDelta: 0.008,
                        longitudeDelta: 0.008,
                      };
                      setCenter(next);
                      onRegionChangeComplete?.(next);
                    }
                    m.props?.onPress?.({ nativeEvent: { coordinate: c } });
                  }}
                  style={styles.markerPill}
                >
                  <View style={[styles.dot, { backgroundColor: pinColor }]} />
                  <Text style={styles.markerPillText} numberOfLines={1}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      )}
    </View>
  );
});

export default MapView;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    height: '100%',
    minHeight: 300,
    position: 'relative',
    backgroundColor: '#E8EEF5',
    overflow: 'hidden',
  },
  topLeftBar: {
    position: 'absolute',
    top: 10,
    left: 52,
    zIndex: 6,
  },
  pickBtn: {
    backgroundColor: 'rgba(30, 35, 64, 0.88)',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
  },
  pickBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  markerStripWrap: {
    position: 'absolute',
    left: 8,
    right: 54,
    bottom: 22,
    zIndex: 6,
  },
  markerStrip: {
    gap: 6,
    paddingHorizontal: 2,
  },
  markerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    maxWidth: 190,
    ...theme.shadow.sm,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  markerPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.text,
  },
});
