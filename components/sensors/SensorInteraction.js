/** Week 7 Parameter & Log Deteksi Gerakan
 * Ditampilkan di dalam bagian lipat Detail Sensor & Grafik (Demo Praktikum)
 * tanpa mengulang status "Pengaman belum aktif" dari kartu utama.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import useShakeDetection from '../../hooks/useShakeDetection';
import { theme } from '../../theme';

export default function SensorInteraction({ sample, active, externalShakeState = null }) {
  const internalState = useShakeDetection(sample, externalShakeState ? false : active);
  const { shaking, count, threshold, incidents } = externalShakeState || internalState;

  return (
    <View style={styles.panel}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Parameter & Log Alarm Gerakan</Text>
        <View style={[styles.badge, shaking && styles.badgeAlert]}>
          <Text style={[styles.badgeText, shaking && styles.badgeAlertText]}>
            ≥ {threshold.toFixed(2)} g
          </Text>
        </View>
      </View>

      <Text style={styles.thresholdNote}>
        Ambang deteksi: perubahan percepatan ≥ {threshold.toFixed(2)} g antar-pembacaan (sampling 200 ms), dengan jeda 2 detik dan getaran haptik 300 ms.
      </Text>

      {incidents && incidents.length > 0 ? (
        <View style={styles.incidentBox}>
          <View style={styles.incidentHeader}>
            <Ionicons name="time-outline" size={15} color={theme.colors.warning} />
            <Text style={styles.incidentTitle}>Catatan waktu insiden ({count} kali)</Text>
          </View>
          <Text style={styles.incidentList}>
            {incidents.map((t, idx) => `#${count - idx}: ${t}`).join('   ·   ')}
          </Text>
        </View>
      ) : (
        <Text style={styles.emptyLog}>
          Belum ada catatan insiden pada sesi ini. Goyangkan perangkat saat pengaman aktif untuk menguji log.
        </Text>
      )}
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
    gap: 8,
  },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  title: { fontSize: 14, fontWeight: '700', color: theme.colors.text, flex: 1 },
  badge: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeText: { fontSize: 11, fontWeight: '700', color: theme.colors.text },
  badgeAlert: { backgroundColor: theme.colors.danger, borderColor: theme.colors.danger },
  badgeAlertText: { color: theme.colors.onPrimary },
  thresholdNote: { fontSize: 12, lineHeight: 18, color: theme.colors.textMuted },
  incidentBox: {
    backgroundColor: theme.colors.warningSoft,
    borderRadius: theme.radius.sm,
    padding: 11,
    gap: 4,
  },
  incidentHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  incidentTitle: { fontSize: 12, fontWeight: '700', color: theme.colors.warning },
  incidentList: { fontSize: 12, color: theme.colors.warning, lineHeight: 18 },
  emptyLog: { fontSize: 12, lineHeight: 17, color: theme.colors.textMuted, fontStyle: 'italic' },
});
