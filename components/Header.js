import React, { memo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../theme';
import { useAuth } from '../contexts/AuthContext';
import PressableScale from './ui/PressableScale';

function Header({
  compact = false,
  title = '',
  onBack = null,
  onPressProfile = null,
  hideProfileButton = false,
}) {
  const { displayName, authUser } = useAuth();
  const userName = displayName || authUser?.name || 'Mahasiswa';

  if (compact) {
    return (
      <View style={[styles.root, styles.rootCompact]}>
        <View style={styles.inner} accessibilityRole="header">
          {onBack ? (
            <PressableScale
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel="Kembali"
              style={styles.backBtn}
            >
              <Ionicons name="arrow-back" size={20} color={theme.colors.text} />
              <Text style={styles.backText}>Kembali</Text>
            </PressableScale>
          ) : (
            <View style={styles.brandRow}>
              <View style={styles.brandBadge}>
                <Ionicons name="cube" size={16} color={theme.colors.primary} />
              </View>
              <Text style={styles.compactTitle} numberOfLines={1}>
                {title || 'TemuBarang'}
              </Text>
            </View>
          )}
          {onBack && !!title && (
            <Text style={styles.centerTitle} numberOfLines={1}>
              {title}
            </Text>
          )}
          {hideProfileButton ? (
            onBack && !!title ? <View style={styles.avatarPlaceholder} /> : null
          ) : (
            <PressableScale
              onPress={onPressProfile}
              disabled={!onPressProfile}
              accessibilityRole={onPressProfile ? 'button' : 'image'}
              accessibilityLabel="Buka profil dan notifikasi"
              style={styles.avatarSm}
            >
              <Ionicons name="person-outline" size={19} color={theme.colors.primary} />
            </PressableScale>
          )}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.inner} accessibilityRole="header">
        <View style={styles.copy}>
          <View style={styles.greetingRow}>
            <Text style={styles.name} numberOfLines={1}>
              Halo, {userName}
            </Text>
            <Ionicons name="sparkles" size={17} color={theme.colors.accent} />
          </View>
          <Text style={styles.subtitle} numberOfLines={1}>
            Ada barang hilang atau kamu temukan?
          </Text>
        </View>
        {!hideProfileButton && (
          <PressableScale
            onPress={onPressProfile}
            disabled={!onPressProfile}
            accessibilityRole={onPressProfile ? 'button' : 'image'}
            accessibilityLabel="Buka profil dan notifikasi"
            style={styles.avatar}
          >
            <Ionicons name="person-outline" size={21} color={theme.colors.primary} />
          </PressableScale>
        )}
      </View>
    </View>
  );
}

export default memo(Header);

const styles = StyleSheet.create({
  root: {
    backgroundColor: theme.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    paddingHorizontal: theme.space.xl,
    paddingTop: 12,
    paddingBottom: 14,
  },
  rootCompact: {
    paddingTop: 8,
    paddingBottom: 10,
  },
  inner: {
    maxWidth: 860,
    width: '100%',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 44,
  },
  copy: { flex: 1, minWidth: 0 },
  greetingRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: {
    ...theme.type.h1,
    color: theme.colors.text,
    flexShrink: 1,
  },
  subtitle: {
    ...theme.type.bodySm,
    color: theme.colors.textMuted,
    marginTop: 2,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 },
  brandBadge: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: theme.colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactTitle: {
    ...theme.type.h2,
    color: theme.colors.text,
    flexShrink: 1,
  },
  centerTitle: {
    ...theme.type.h3,
    color: theme.colors.text,
    flex: 1,
    textAlign: 'center',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingRight: 10,
    paddingVertical: 6,
    borderRadius: theme.radius.sm,
  },
  backText: {
    ...theme.type.bodySm,
    fontWeight: '700',
    color: theme.colors.text,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 15,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarSm: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.primaryBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarPlaceholder: {
    width: 44,
    height: 44,
  },
});
