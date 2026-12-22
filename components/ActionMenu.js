import React, { memo, useMemo } from 'react';
import { View, Text, StyleSheet, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../theme';
import PressableScale from './ui/PressableScale';

function ActionMenu({ onLost, onFound }) {
  const { width } = useWindowDimensions();
  const narrow = width < 350;
  const actions = useMemo(
    () => [
      {
        icon: 'megaphone-outline',
        title: 'Saya Kehilangan',
        desc: 'Laporkan barangmu yang hilang',
        color: theme.colors.lost,
        bg: theme.colors.lostSoft,
        border: '#F7CFD6',
        onPress: onLost,
        cta: 'Lapor hilang',
      },
      {
        icon: 'hand-left-outline',
        title: 'Saya Menemukan',
        desc: 'Bantu barang kembali ke pemiliknya',
        color: theme.colors.found,
        bg: theme.colors.foundSoft,
        border: '#C6E7D7',
        onPress: onFound,
        cta: 'Lapor temuan',
      },
    ],
    [onLost, onFound]
  );

  return (
    <View style={[styles.row, { flexDirection: narrow ? 'column' : 'row' }]}>
      {actions.map(action => (
        <PressableScale
          key={action.title}
          onPress={action.onPress}
          accessibilityRole="button"
          accessibilityLabel={`${action.title}. ${action.cta}`}
          accessibilityHint={action.desc}
          style={[
            styles.card,
            {
              backgroundColor: action.bg,
              borderColor: action.border,
              marginBottom: narrow ? 10 : 0,
            },
          ]}
        >
          <View>
            <View style={styles.iconWrap}>
              <Ionicons name={action.icon} size={22} color={action.color} />
            </View>
            <Text style={[styles.title, { color: action.color }]}>{action.title}</Text>
            <Text style={styles.desc}>{action.desc}</Text>
          </View>
          <View style={[styles.ctaPill, { backgroundColor: action.color }]}>
            <Text style={styles.ctaText}>{action.cta}</Text>
            <Ionicons name="arrow-forward" size={14} color={theme.colors.onPrimary} />
          </View>
        </PressableScale>
      ))}
    </View>
  );
}

export default memo(ActionMenu);

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  card: {
    flex: 1,
    minWidth: 0,
    borderRadius: theme.radius.lg,
    padding: 16,
    minHeight: 168,
    borderWidth: 1,
    justifyContent: 'space-between',
    ...theme.shadow.sm,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  title: {
    ...theme.type.h3,
    fontWeight: '800',
    marginBottom: 4,
  },
  desc: {
    color: theme.colors.text,
    opacity: 0.78,
    fontSize: 13,
    lineHeight: 18,
  },
  ctaPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 14,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: theme.radius.pill,
  },
  ctaText: {
    color: theme.colors.onPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
});
