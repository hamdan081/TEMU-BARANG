/** Week 7 Data Real-time
 * Ditampilkan di dalam bagian lipat Detail Sensor & Grafik (Demo Praktikum).
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GRAVITY_MS2 } from '../../hooks/useAccelerometer';
import { theme } from '../../theme';

const AXES = [
  { key: 'x', label: 'X (Kiri-Kanan)', color: theme.colors.lost, background: theme.colors.lostSoft },
  { key: 'y', label: 'Y (Maju-Mundur)', color: theme.colors.found, background: theme.colors.foundSoft },
  { key: 'z', label: 'Z (Vertikal)', color: theme.colors.primary, background: theme.colors.primarySoft },
];
const MAX_POINTS = 24;
const toMS2 = value => (value * GRAVITY_MS2).toFixed(2);

export default function SensorDashboard({ sample, active, externalHistory = null }) {
  const [internalHistory, setInternalHistory] = useState([]);
  useEffect(() => {
    if (externalHistory) return;
    if (!active) {
      setInternalHistory([]);
      return;
    }
    if (sample) setInternalHistory(previous => [...previous.slice(-(MAX_POINTS - 1)), sample]);
  }, [sample, active, externalHistory]);

  const history = externalHistory || internalHistory;

  return (
    <View style={styles.panel}>
      <View style={styles.headerRow}>
        <Text style={styles.subtitle}>Grafik Gerakan (24 Sampel)</Text>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>Real-time · 200 ms</Text>
        </View>
      </View>
      <Text style={styles.hint}>
        Percepatan sumbu X, Y, Z (m/s²). Saat ponsel diam di meja datar, sumbu Z stabil di sekitar 9,8 m/s² (gravitasi bumi).
      </Text>

      <View style={styles.cards}>
        {AXES.map(axis => (
          <View key={axis.key} style={[styles.card, { backgroundColor: axis.background }]}>
            <Text style={[styles.axis, { color: axis.color }]}>{axis.label.split(' ')[0]}</Text>
            <Text style={[styles.axisDesc, { color: axis.color }]} numberOfLines={1}>
              {axis.label.split(' ').slice(1).join(' ')}
            </Text>
            <Text
              accessibilityLabel={`Sumbu ${axis.label}: ${sample ? toMS2(sample[axis.key]) : 'belum ada data'} meter per detik kuadrat`}
              style={[styles.reading, { color: axis.color }]}
              adjustsFontSizeToFit
              numberOfLines={1}
            >
              {sample ? toMS2(sample[axis.key]) : '—'}
            </Text>
            <Text style={[styles.unit, { color: axis.color }]}>m/s²</Text>
          </View>
        ))}
      </View>

      <View style={styles.chart} accessibilityLabel="Grafik titik riwayat accelerometer X, Y, Z">
        <View style={styles.axisLine} />
        {history.length === 0 ? (
          <Text style={styles.placeholder}>Aktifkan Pengaman untuk mulai merekam grafik.</Text>
        ) : (
          history.map((point, i) => (
            <View key={`${point.timestamp}-${i}`} style={styles.chartColumn}>
              {AXES.map(axis => {
                const ms2 = point[axis.key] * GRAVITY_MS2;
                const percent = Math.max(5, Math.min(95, 50 + (ms2 / 20) * 45));
                return (
                  <View
                    key={axis.key}
                    style={[styles.dot, { bottom: `${percent}%`, backgroundColor: axis.color }]}
                  />
                );
              })}
            </View>
          ))
        )}
      </View>

      <View style={styles.legend}>
        {AXES.map(axis => (
          <View key={axis.key} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: axis.color }]} />
            <Text style={styles.legendText}>{axis.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: theme.colors.surfaceMuted,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.radius.md,
    padding: 14,
    gap: 10,
    marginBottom: 12,
  },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  subtitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text, flex: 1 },
  badge: {
    backgroundColor: theme.colors.surface,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.primaryBorder,
  },
  badgeText: { fontSize: 11, fontWeight: '700', color: theme.colors.primary },
  hint: { fontSize: 12, lineHeight: 18, color: theme.colors.textMuted },
  cards: { flexDirection: 'row', gap: 8 },
  card: {
    flex: 1,
    alignItems: 'center',
    borderRadius: theme.radius.sm,
    paddingVertical: 10,
    paddingHorizontal: 6,
    minWidth: 0,
  },
  axis: { fontSize: 14, fontWeight: '800' },
  axisDesc: { fontSize: 11, fontWeight: '600', opacity: 0.85 },
  reading: { fontSize: 18, fontWeight: '800', marginTop: 3, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 11, fontWeight: '600', marginTop: 1 },
  chart: {
    height: 128,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingVertical: 10,
    paddingHorizontal: 8,
    overflow: 'hidden',
  },
  axisLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    height: 1,
    backgroundColor: theme.colors.border,
  },
  chartColumn: { flex: 1, position: 'relative', height: '100%' },
  dot: { width: 6, height: 6, borderRadius: 3, position: 'absolute', alignSelf: 'center' },
  placeholder: {
    color: theme.colors.textMuted,
    textAlign: 'center',
    alignSelf: 'center',
    fontSize: 12,
    lineHeight: 18,
    flex: 1,
  },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center' },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { color: theme.colors.textMuted, fontWeight: '600', fontSize: 11 },
});
