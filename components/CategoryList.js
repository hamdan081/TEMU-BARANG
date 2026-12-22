import React, { memo } from 'react';
import { View, Text, StyleSheet, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { categories } from '../models/Barang';
import { theme } from '../theme';
import PressableScale from './ui/PressableScale';

const categoryIcons = {
  Elektronik: 'phone-portrait-outline',
  Dokumen: 'document-text-outline',
  Pakaian: 'shirt-outline',
  Aksesoris: 'key-outline',
  Perlengkapan: 'briefcase-outline',
  Lainnya: 'cube-outline',
};

function CategoryList({ onSelect, counts = null }) {
  const { width } = useWindowDimensions();
  const cols = width < 350 ? 2 : width >= 768 ? 6 : 3;

  return (
    <View style={styles.section}>
      <View style={styles.headingRow}>
        <Text style={styles.title} accessibilityRole="header">
          Telusuri Kategori
        </Text>
      </View>
      <View style={styles.grid}>
        {categories.map(cat => {
          const count = counts && typeof counts[cat] === 'number' ? counts[cat] : null;
          return (
            <PressableScale
              key={cat}
              onPress={() => onSelect(cat)}
              accessibilityRole="button"
              accessibilityLabel={count !== null ? `Kategori ${cat}, ${count} laporan` : `Kategori ${cat}`}
              style={[styles.category, { width: `${100 / cols - 2}%` }]}
            >
              <View style={styles.iconWrap}>
                <Ionicons name={categoryIcons[cat] || 'grid-outline'} size={21} color={theme.colors.primary} />
              </View>
              <Text style={styles.label} numberOfLines={1}>
                {cat}
              </Text>
              {count !== null && (
                <Text style={styles.countText} numberOfLines={1}>
                  {count} laporan
                </Text>
              )}
            </PressableScale>
          );
        })}
      </View>
    </View>
  );
}

export default memo(CategoryList);

const styles = StyleSheet.create({
  section: { marginBottom: 20 },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: {
    ...theme.type.h2,
    color: theme.colors.text,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  category: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    minHeight: 96,
    backgroundColor: theme.colors.surface,
    marginBottom: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    paddingVertical: 12,
    gap: 5,
    ...theme.shadow.sm,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: theme.colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  label: {
    fontSize: 13,
    color: theme.colors.text,
    textAlign: 'center',
    fontWeight: '700',
  },
  countText: {
    fontSize: 12,
    color: theme.colors.textMuted,
    textAlign: 'center',
  },
});
