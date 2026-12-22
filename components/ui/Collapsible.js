import React, { useEffect, useRef, useState } from 'react';
import { Animated, LayoutAnimation, Platform, Pressable, StyleSheet, Text, UIManager, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useReduceMotion } from './motion';
import { theme } from '../../theme';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental && !global?.nativeFabricUIManager) {
  try { UIManager.setLayoutAnimationEnabledExperimental(true); } catch {}
}

/** Bagian lipat (1 ketukan) dengan chevron berputar dan LayoutAnimation. */
export default function Collapsible({ title, subtitle, icon = 'code-slash-outline', initiallyOpen = false, children }) {
  const [open, setOpen] = useState(initiallyOpen);
  const reduce = useReduceMotion();
  const rot = useRef(new Animated.Value(initiallyOpen ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(rot, { toValue: open ? 1 : 0, duration: reduce ? 0 : theme.motion.base, useNativeDriver: true }).start();
  }, [open, reduce]);
  const toggle = () => {
    if (!reduce) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpen(v => !v);
  };
  const rotate = rot.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  return (
    <View style={styles.box}>
      <Pressable onPress={toggle} style={styles.head} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={title}>
        <View style={styles.iconWrap}><Ionicons name={icon} size={20} color={theme.colors.primary} /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{title}</Text>
          {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
        </View>
        <Animated.View style={{ transform: [{ rotate }] }}><Ionicons name="chevron-down" size={20} color={theme.colors.textMuted} /></Animated.View>
      </Pressable>
      {open && <View style={styles.body}>{children}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 12, overflow: 'hidden', ...theme.shadow.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, minHeight: 64 },
  iconWrap: { width: 40, height: 40, borderRadius: 12, backgroundColor: theme.colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  title: { ...theme.type.h3, color: theme.colors.text },
  subtitle: { ...theme.type.caption, fontWeight: '400', color: theme.colors.textMuted, marginTop: 2 },
  body: { paddingHorizontal: 14, paddingBottom: 14, borderTopWidth: 1, borderTopColor: theme.colors.border, paddingTop: 12 },
});
