import React, { memo, useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ItemCard from './ItemCard';
import SkeletonCard from './ui/Skeleton';
import PressableScale from './ui/PressableScale';
import { theme } from '../theme';

function LatestItems({ items, onOpen, onViewAll, loading = false, currentUserId = null, onCreateReport = null }) {
  const latestItems = useMemo(() => items.slice(0, 3), [items]);

  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <Text style={styles.title} accessibilityRole="header">
          Laporan Terbaru
        </Text>
        <PressableScale
          onPress={onViewAll}
          accessibilityRole="button"
          accessibilityLabel="Lihat semua laporan"
          style={styles.action}
        >
          <Text style={styles.actionText}>Lihat semua</Text>
          <Ionicons name="arrow-forward" size={15} color={theme.colors.primary} />
        </PressableScale>
      </View>

      {loading ? (
        <SkeletonCard count={3} />
      ) : latestItems.length ? (
        latestItems.map((item, idx) => (
          <ItemCard
            key={item.id}
            item={item}
            index={idx}
            isMine={currentUserId !== null && Number(item.ownerId) === Number(currentUserId)}
            onPress={onOpen}
            compact
          />
        ))
      ) : (
        <View style={styles.emptyCard}>
          <View style={styles.emptyIcon}>
            <Ionicons name="document-text-outline" size={24} color={theme.colors.primary} />
          </View>
          <Text style={styles.emptyTitle}>Belum ada laporan</Text>
          <Text style={styles.emptyDesc}>Laporan barang hilang dan temuan akan muncul di sini.</Text>
          {onCreateReport && (
            <PressableScale onPress={onCreateReport} accessibilityRole="button" style={styles.emptyCta}>
              <Text style={styles.emptyCtaText}>Buat laporan</Text>
            </PressableScale>
          )}
        </View>
      )}
    </View>
  );
}

export default memo(LatestItems);

const styles = StyleSheet.create({
  section: { paddingBottom: 16 },
  heading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  title: {
    ...theme.type.h2,
    color: theme.colors.text,
  },
  action: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
  },
  actionText: {
    color: theme.colors.primary,
    fontWeight: '700',
    fontSize: 13,
  },
  emptyCard: {
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 24,
  },
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: theme.colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  emptyTitle: { ...theme.type.h3, color: theme.colors.text, marginBottom: 4 },
  emptyDesc: { ...theme.type.bodySm, color: theme.colors.textMuted, textAlign: 'center' },
  emptyCta: {
    marginTop: 14,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: theme.radius.md,
    minHeight: 44,
    justifyContent: 'center',
  },
  emptyCtaText: { color: theme.colors.onPrimary, fontSize: 14, fontWeight: '700' },
});
