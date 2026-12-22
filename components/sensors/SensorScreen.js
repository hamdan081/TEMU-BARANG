/** Week 7 Task 01: Status & Kontrol Pengaman Meja
 * Tampilan utama disederhanakan menjadi 1 kartu ramah pengguna baru,
 * sedangkan seluruh telemetri & grafik praktikum tersedia 1-ketukan di accordion.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import useAccelerometer, { GRAVITY_MS2 } from '../../hooks/useAccelerometer';
import useShakeDetection from '../../hooks/useShakeDetection';
import SensorDashboard from './SensorDashboard';
import SensorInteraction from './SensorInteraction';
import PressableScale from '../ui/PressableScale';
import Collapsible from '../ui/Collapsible';
import { lightHaptic, useReduceMotion } from '../ui/motion';
import { theme } from '../../theme';

const MAX_POINTS = 24;
const SENSITIVITY_OPTIONS = [
  { key: 'high', label: 'Sensitif', threshold: 0.15 },
  { key: 'normal', label: 'Normal', threshold: 0.25 },
  { key: 'low', label: 'Kuat', threshold: 0.55 },
];
const toMS2 = val => (val !== undefined && val !== null ? (val * GRAVITY_MS2).toFixed(2) : '—');

export default function SensorScreen({ onReportLost }) {
  const { active, permission, error, sample, start, stop } = useAccelerometer();
  const [sensitivityKey, setSensitivityKey] = useState('normal');
  const selectedSensitivity =
    SENSITIVITY_OPTIONS.find(o => o.key === sensitivityKey) || SENSITIVITY_OPTIONS[1];

  const shakeState = useShakeDetection(sample, active, selectedSensitivity.threshold);
  const { shaking, count, threshold, lastAlertTime } = shakeState;

  const [history, setHistory] = useState([]);
  useEffect(() => {
    if (!active) {
      setHistory([]);
      return;
    }
    if (sample) setHistory(prev => [...prev.slice(-(MAX_POINTS - 1)), sample]);
  }, [sample, active]);

  const reduce = useReduceMotion();
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!shaking || reduce) {
      pulse.setValue(1);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.03, duration: 220, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 220, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [shaking, reduce]);

  const statusTone = !active
    ? {
        box: styles.statusInactive,
        icon: 'shield-outline',
        color: theme.colors.textMuted,
        title: 'Pengaman Meja Nonaktif',
        desc: 'Aktifkan saat kamu meninggalkan laptop atau tas sebentar di meja perpustakaan/kantin.',
      }
    : shaking
    ? {
        box: styles.statusAlert,
        icon: 'notifications',
        color: theme.colors.danger,
        title: 'Gerakan Terdeteksi!',
        desc: 'Ponsel baru saja digeser atau diangkat dari posisi semula. Alarm getar aktif!',
      }
    : {
        box: styles.statusActive,
        icon: 'shield-checkmark',
        color: theme.colors.success,
        title: 'Pengaman Aktif · Mengawasi Meja',
        desc: sample
          ? 'Permukaan meja tenang. Ponsel akan bergetar jika barangmu digeser atau diangkat.'
          : 'Menghubungkan ke sensor gerak perangkat...',
      };

  return (
    <View style={styles.container}>
      {/* KARTU UTAMA PENGGUNA (1 KARTU BERSIH & JELAS) */}
      <View style={styles.mainCard}>
        <Animated.View
          accessibilityLiveRegion="polite"
          style={[styles.statusBanner, statusTone.box, shaking && { transform: [{ scale: pulse }] }]}
        >
          <View style={styles.statusIconCircle}>
            <Ionicons name={statusTone.icon} size={26} color={statusTone.color} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.statusTitle, { color: statusTone.color }]}>
              {statusTone.title}
            </Text>
            <Text style={styles.statusDesc}>{statusTone.desc}</Text>
          </View>
        </Animated.View>

        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={active ? 'Matikan pengaman meja' : 'Aktifkan pengaman meja'}
          style={[styles.actionBtn, active && styles.actionBtnStop]}
          onPress={active ? stop : start}
        >
          <Ionicons
            name={active ? 'stop-circle-outline' : 'shield-checkmark-outline'}
            size={21}
            color={theme.colors.onPrimary}
          />
          <Text style={styles.actionBtnText}>{active ? 'Matikan' : 'Aktifkan Pengaman'}</Text>
        </PressableScale>

        {!!error && (
          <Text accessibilityLiveRegion="polite" style={styles.error}>
            {error}
          </Text>
        )}

        {/* Pilihan Kepekaan Gerakan */}
        <View style={styles.sensitivityRow}>
          <Text style={styles.sensitivityLabel}>Kepekaan:</Text>
          <View style={styles.sensitivitySegment}>
            {SENSITIVITY_OPTIONS.map(opt => {
              const selected = opt.key === sensitivityKey;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => {
                    if (!selected) {
                      lightHaptic('tap');
                      setSensitivityKey(opt.key);
                    }
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={[styles.sensitivityChip, selected && styles.sensitivityChipActive]}
                >
                  <Text
                    style={[
                      styles.sensitivityChipText,
                      selected && styles.sensitivityChipTextActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Penghitung Gerakan Terdeteksi */}
        <View style={styles.counterRow}>
          <View style={styles.counterCell}>
            <Text style={styles.counterLabel}>Gerakan terdeteksi</Text>
            <Text style={[styles.counterValue, count > 0 && { color: theme.colors.danger }]}>
              {count} kali
            </Text>
          </View>
          <View style={styles.counterDivider} />
          <View style={styles.counterCell}>
            <Text style={styles.counterLabel}>Waktu terakhir</Text>
            <Text style={styles.counterValue}>{lastAlertTime || '—'}</Text>
          </View>
        </View>

        {/* Pintasan Lapor Kehilangan jika terjadi gerakan mencurigakan */}
        {onReportLost && (count > 0 || shaking) && (
          <View style={styles.emergencyCard}>
            <Text style={styles.emergencyTitle}>Barangmu benar-benar hilang?</Text>
            <Text style={styles.emergencyDesc}>
              Segera buat laporan kehilangan agar warga kampus lain dapat membantu mencarinya.
            </Text>
            <PressableScale
              onPress={onReportLost}
              accessibilityRole="button"
              accessibilityLabel="Lapor hilang sekarang"
              style={styles.emergencyBtn}
            >
              <Ionicons name="megaphone-outline" size={17} color={theme.colors.onPrimary} />
              <Text style={styles.emergencyBtnText}>Lapor hilang sekarang</Text>
            </PressableScale>
          </View>
        )}

        {/* 3 Langkah Cara Pakai Singkat */}
        <View style={styles.stepsBox}>
          <Text style={styles.stepsHeading}>Cara pakai singkat</Text>
          {[
            'Taruh ponsel di atas laptop atau tas di meja.',
            'Ketuk tombol Aktifkan Pengaman.',
            'Ponsel otomatis bergetar jika barang tersenggol, digeser, atau diangkat.',
          ].map((step, i) => (
            <View key={i} style={styles.stepRow}>
              <View style={styles.stepNumBadge}>
                <Text style={styles.stepNumText}>{i + 1}</Text>
              </View>
              <Text style={styles.stepText}>{step}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* ACCORDION TEKNIS (TERTUTUP DEFAULT, 1 KETUKAN SAAT DEMO PRAKTIKUM) */}
      <Collapsible
        title="Detail Sensor & Grafik (Demo Praktikum)"
        subtitle={`Nilai X/Y/Z (m/s²), grafik real-time 24 sampel, izin & ambang ${threshold
          .toFixed(2)
          .replace('.', ',')} g`}
        icon="pulse-outline"
      >
        <View style={styles.techMetaRow}>
          <Text style={styles.techMetaLabel}>Status izin sensor:</Text>
          <Text style={styles.techMetaValue}>{permission}</Text>
        </View>

        <View style={styles.readingsRow}>
          {['x', 'y', 'z'].map(axis => (
            <View key={axis} style={styles.readingCard}>
              <Text style={styles.readingLabel}>{axis.toUpperCase()}</Text>
              <Text style={styles.readingVal}>{sample ? toMS2(sample[axis]) : '—'}</Text>
              <Text style={styles.readingUnit}>m/s²</Text>
            </View>
          ))}
        </View>

        {Platform.OS === 'web' && (
          <Text style={styles.webNote}>
            Catatan Web: Browser dapat membatasi sensor gerak atau membutuhkan HTTPS dan izin perangkat.
          </Text>
        )}

        <SensorDashboard sample={sample} active={active} externalHistory={history} />
        <SensorInteraction sample={sample} active={active} externalShakeState={shakeState} />
      </Collapsible>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingBottom: 24, gap: 14 },
  mainCard: {
    backgroundColor: theme.colors.surface,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.radius.xl,
    padding: 18,
    gap: 14,
    ...theme.shadow.sm,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
  },
  statusInactive: {
    backgroundColor: theme.colors.surfaceMuted,
    borderColor: theme.colors.border,
  },
  statusActive: {
    backgroundColor: theme.colors.successSoft,
    borderColor: '#C6E7D7',
  },
  statusAlert: {
    backgroundColor: theme.colors.dangerSoft,
    borderColor: '#F7CFD6',
  },
  statusIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusTitle: { fontSize: 15, fontWeight: '800' },
  statusDesc: { fontSize: 13, lineHeight: 18, color: theme.colors.textMuted, marginTop: 3 },

  actionBtn: {
    backgroundColor: theme.colors.primary,
    minHeight: 54,
    paddingHorizontal: 18,
    borderRadius: theme.radius.md,
    flexDirection: 'row',
    gap: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnStop: { backgroundColor: theme.colors.danger },
  actionBtnText: { color: theme.colors.onPrimary, fontWeight: '800', fontSize: 16 },

  error: {
    color: theme.colors.danger,
    backgroundColor: theme.colors.dangerSoft,
    padding: 12,
    borderRadius: theme.radius.sm,
    lineHeight: 18,
    fontSize: 13,
  },

  sensitivityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  sensitivityLabel: { fontSize: 13, fontWeight: '700', color: theme.colors.textMuted },
  sensitivitySegment: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.radius.sm,
    padding: 3,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  sensitivityChip: {
    flex: 1,
    minHeight: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sensitivityChipActive: {
    backgroundColor: theme.colors.surface,
    ...theme.shadow.sm,
  },
  sensitivityChipText: { fontSize: 12, fontWeight: '600', color: theme.colors.textMuted },
  sensitivityChipTextActive: { color: theme.colors.primary, fontWeight: '700' },

  counterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  counterCell: { flex: 1, alignItems: 'center' },
  counterDivider: { width: 1, height: 28, backgroundColor: theme.colors.border },
  counterLabel: { fontSize: 12, color: theme.colors.textMuted, fontWeight: '600' },
  counterValue: { fontSize: 16, fontWeight: '800', color: theme.colors.text, marginTop: 3 },

  emergencyCard: {
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.primaryBorder,
    borderRadius: theme.radius.md,
    padding: 14,
    gap: 6,
  },
  emergencyTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  emergencyDesc: { fontSize: 13, lineHeight: 18, color: theme.colors.textMuted },
  emergencyBtn: {
    minHeight: 46,
    backgroundColor: theme.colors.primary,
    borderRadius: theme.radius.md,
    paddingVertical: 10,
    paddingHorizontal: 14,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  emergencyBtnText: { color: theme.colors.onPrimary, fontSize: 14, fontWeight: '700' },

  stepsBox: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: 14,
    gap: 9,
  },
  stepsHeading: { fontSize: 13, fontWeight: '700', color: theme.colors.text, marginBottom: 2 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepNumBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: theme.colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumText: { fontSize: 12, fontWeight: '800', color: theme.colors.primary },
  stepText: { flex: 1, fontSize: 13, lineHeight: 19, color: theme.colors.textMuted },

  techMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  techMetaLabel: { fontSize: 13, color: theme.colors.textMuted, fontWeight: '600' },
  techMetaValue: { fontSize: 13, color: theme.colors.text, fontWeight: '700' },
  readingsRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  readingCard: {
    flex: 1,
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  readingLabel: { fontSize: 12, fontWeight: '700', color: theme.colors.textMuted },
  readingVal: {
    fontSize: 17,
    fontWeight: '800',
    color: theme.colors.text,
    marginVertical: 2,
    fontVariant: ['tabular-nums'],
  },
  readingUnit: { fontSize: 11, color: theme.colors.textMuted },
  webNote: { fontSize: 12, lineHeight: 17, color: theme.colors.textMuted, marginBottom: 12 },
});
