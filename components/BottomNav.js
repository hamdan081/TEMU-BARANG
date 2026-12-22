import React, { memo, useEffect, useRef } from 'react';
import { Animated, View, Pressable, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../theme';
import { lightHaptic, useReduceMotion } from './ui/motion';

const tabs = [
  { key: 'home', icon: 'home-outline', activeIcon: 'home', label: 'Beranda' },
  { key: 'list', icon: 'compass-outline', activeIcon: 'compass', label: 'Jelajahi' },
  { key: 'report', icon: 'add', activeIcon: 'add', label: 'Lapor', isFab: true },
  { key: 'map', icon: 'map-outline', activeIcon: 'map', label: 'Peta' },
  { key: 'more', icon: 'person-circle-outline', activeIcon: 'person-circle', label: 'Akun' },
];

const TabItem = memo(function TabItem({ item, selected, onSelect, reduce }) {
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!selected || reduce) return;
    scale.setValue(0.9);
    Animated.spring(scale, {
      toValue: 1,
      useNativeDriver: true,
      speed: 28,
      bounciness: 10,
    }).start();
  }, [selected, reduce]);

  const handlePressIn = () => {
    if (reduce) return;
    Animated.spring(scale, { toValue: item.isFab ? 0.91 : 0.94, useNativeDriver: true, speed: 40, bounciness: 0 }).start();
  };
  const handlePressOut = () => {
    if (reduce) return;
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 30, bounciness: 8 }).start();
  };
  const handlePress = () => {
    lightHaptic('tap');
    onSelect(item.key);
  };

  if (item.isFab) {
    return (
      <Pressable
        onPress={handlePress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        accessibilityRole="tab"
        accessibilityLabel="Buat laporan barang"
        accessibilityState={{ selected }}
        style={styles.fabTab}
      >
        <Animated.View style={[styles.fabCircle, selected && styles.fabCircleSelected, { transform: [{ scale }] }]}>
          <Ionicons name="add" size={27} color={theme.colors.onPrimary} />
        </Animated.View>
        <Text style={[styles.label, styles.fabLabel, selected && styles.labelSelected]} numberOfLines={1}>
          {item.label}
        </Text>
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      accessibilityRole="tab"
      accessibilityLabel={item.label}
      accessibilityState={{ selected }}
      style={styles.tab}
    >
      <Animated.View style={[styles.iconWrap, selected && styles.iconWrapSelected, { transform: [{ scale }] }]}>
        <Ionicons
          name={selected ? item.activeIcon : item.icon}
          size={21}
          color={selected ? theme.colors.primary : theme.colors.textSubtle}
        />
      </Animated.View>
      <Text style={[styles.label, selected && styles.labelSelected]} numberOfLines={1}>
        {item.label}
      </Text>
    </Pressable>
  );
});

function BottomNav({ active, onSelect }) {
  const reduce = useReduceMotion();
  return (
    <View style={styles.base}>
      <View style={styles.row} accessibilityRole="tablist">
        {tabs.map(item => (
          <TabItem
            key={item.key}
            item={item}
            selected={active === item.key}
            onSelect={onSelect}
            reduce={reduce}
          />
        ))}
      </View>
    </View>
  );
}

export default memo(BottomNav);

const styles = StyleSheet.create({
  base: {
    backgroundColor: theme.colors.surface,
    borderTopColor: theme.colors.border,
    borderTopWidth: 1,
    paddingTop: 6,
    paddingBottom: 6,
    shadowColor: '#1E2A6B',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 10,
  },
  row: {
    maxWidth: 860,
    width: '100%',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-around',
  },
  tab: {
    flex: 1,
    minHeight: 58,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    paddingVertical: 2,
    gap: 3,
  },
  fabTab: {
    flex: 1,
    minHeight: 58,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: 4,
    paddingBottom: 2,
    gap: 3,
  },
  fabCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    marginTop: -18,
    backgroundColor: theme.colors.primary,
    borderWidth: 3,
    borderColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadow.md,
  },
  fabCircleSelected: {
    backgroundColor: theme.colors.primaryDark,
    borderColor: theme.colors.accentSoft,
  },
  iconWrap: {
    width: 48,
    height: 30,
    borderRadius: theme.radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapSelected: {
    backgroundColor: theme.colors.primarySoft,
  },
  label: {
    fontSize: 12,
    lineHeight: 15,
    color: theme.colors.textMuted,
    fontWeight: '600',
  },
  fabLabel: {
    fontWeight: '700',
    color: theme.colors.primary,
  },
  labelSelected: {
    color: theme.colors.primary,
    fontWeight: '800',
  },
});
