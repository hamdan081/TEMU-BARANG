import React, { memo, useCallback, useMemo, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { resolveImageUrl } from '../services/api';
import { theme } from '../theme';
import PressableScale from './ui/PressableScale';
import FadeIn from './ui/FadeIn';

export function formatRelativeDate(rawDate) {
  if (!rawDate) return '';
  const str = String(rawDate).trim();
  const parsed = new Date(str.length === 10 ? `${str}T00:00:00` : str);
  if (Number.isNaN(parsed.getTime())) return str;

  const now = new Date();
  const diffMs = now.getTime() - parsed.getTime();
  if (diffMs < 0) return str;

  const hasTime = str.length > 10 && str.includes(':');
  if (hasTime) {
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return 'Baru saja';
    if (mins < 60) return `${mins} menit lalu`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours} jam lalu`;
  }

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfTarget = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  const days = Math.round((startOfToday - startOfTarget) / 86400000);

  if (days === 0) return 'Hari ini';
  if (days === 1) return 'Kemarin';
  if (days > 1 && days <= 7) return `${days} hari lalu`;
  if (days > 7 && days <= 30) return `${Math.floor(days / 7)} minggu lalu`;
  return str;
}

function ItemCard({ item, onPress, compact = false, index = 99, isMine = false }) {
  const statusToken = theme.status[item.status] || theme.status['Belum Ditemukan'];
  const typeToken = theme.reportType[item.jenisLaporan] || theme.reportType.Hilang;
  const [imgError, setImgError] = useState(false);
  const resolvedUri = useMemo(() => resolveImageUrl(item.image), [item.image]);
  const showImage = Boolean(resolvedUri && !imgError && /^(https?:|file:)/.test(resolvedUri));
  const relativeDate = useMemo(() => formatRelativeDate(item.tanggal), [item.tanggal]);

  const handlePress = useCallback(() => {
    onPress?.(item);
  }, [onPress, item]);

  const card = (
    <PressableScale
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={`${item.nama}, ${typeToken.label}, status ${item.status}, lokasi ${item.lokasi}`}
      accessibilityHint="Buka detail laporan"
      style={styles.card}
    >
      {showImage ? (
        <Image
          source={{ uri: resolvedUri }}
          style={compact ? styles.imageCompact : styles.image}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={120}
          accessibilityLabel={`Foto ${item.nama}`}
          onError={() => setImgError(true)}
        />
      ) : (
        <View style={[compact ? styles.imageCompact : styles.image, styles.imagePlaceholder, { backgroundColor: typeToken.bg }]}>
          <Ionicons name={typeToken.icon || 'cube-outline'} size={26} color={typeToken.fg} />
        </View>
      )}
      <View style={styles.content}>
        <View style={styles.topRow}>
          <Text style={styles.name} numberOfLines={compact ? 1 : 2}>
            {item.nama}
          </Text>
          {isMine && (
            <View style={styles.mineBadge}>
              <Text style={styles.mineBadgeText}>Milikku</Text>
            </View>
          )}
        </View>
        <View style={styles.metaRow}>
          <Ionicons name="location-outline" size={14} color={theme.colors.textMuted} />
          <Text style={styles.metaText} numberOfLines={1}>
            {item.lokasi}
          </Text>
        </View>
        {!compact && (
          <Text style={styles.subMeta} numberOfLines={1}>
            {item.kategori} {relativeDate ? `· ${relativeDate}` : ''}
          </Text>
        )}
        <View style={styles.badgeRow}>
          <View style={[styles.badge, { backgroundColor: typeToken.bg }]}>
            <Text style={[styles.badgeText, { color: typeToken.fg }]}>{typeToken.label}</Text>
          </View>
          <View style={[styles.badge, { backgroundColor: statusToken.bg }]}>
            <Text style={[styles.badgeTextSecondary, { color: statusToken.fg }]}>{item.status}</Text>
          </View>
        </View>
      </View>
      <Ionicons name="chevron-forward" size={18} color={theme.colors.textSubtle} />
    </PressableScale>
  );

  if (index < 8) {
    return <FadeIn index={index}>{card}</FadeIn>;
  }
  return card;
}

export default memo(ItemCard);

const styles = StyleSheet.create({
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderColor: theme.colors.border,
    borderWidth: 1,
    padding: 12,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 104,
    gap: 12,
    ...theme.shadow.sm,
  },
  image: {
    width: 78,
    height: 78,
    borderRadius: 13,
    backgroundColor: theme.colors.surfaceMuted,
  },
  imageCompact: {
    width: 66,
    height: 66,
    borderRadius: 12,
    backgroundColor: theme.colors.surfaceMuted,
  },
  imagePlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { flex: 1, minWidth: 0 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  name: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
    color: theme.colors.text,
    fontWeight: '700',
  },
  mineBadge: {
    backgroundColor: theme.colors.primarySoft,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  mineBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 3 },
  metaText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: theme.colors.textMuted,
  },
  subMeta: {
    fontSize: 12,
    lineHeight: 16,
    color: theme.colors.textMuted,
    marginBottom: 4,
  },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  badge: {
    alignSelf: 'flex-start',
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: 8,
  },
  badgeText: { fontWeight: '700', fontSize: 12 },
  badgeTextSecondary: { fontWeight: '600', fontSize: 12 },
});
