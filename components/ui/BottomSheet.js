import React, { useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { easeOut, useReduceMotion } from './motion';
import { theme } from '../../theme';

/**
 * Modal dengan overlay fade terpisah dan panel slide-up.
 * variant="center" untuk dialog di tengah layar.
 */
export default function BottomSheet({ visible, onClose, title, subtitle, children, footer, variant = 'sheet', maxWidth = 560 }) {
  const reduce = useReduceMotion();
  const [mounted, setMounted] = useState(visible);
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      Animated.timing(progress, { toValue: 1, duration: reduce ? 0 : theme.motion.slow, easing: easeOut, useNativeDriver: true }).start();
    } else if (mounted) {
      Animated.timing(progress, { toValue: 0, duration: reduce ? 0 : theme.motion.base, useNativeDriver: true }).start(({ finished }) => { if (finished) setMounted(false); });
    }
  }, [visible]);

  if (!mounted) return null;
  const distance = variant === 'sheet' ? Dimensions.get('window').height * 0.4 : 24;
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] });

  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.overlay, { opacity: progress }]}>
          <Pressable style={styles.flex} onPress={onClose} accessibilityRole="button" accessibilityLabel="Tutup" />
        </Animated.View>
        <View style={[styles.flex, variant === 'sheet' ? styles.sheetHost : styles.centerHost]} pointerEvents="box-none">
          <Animated.View style={[variant === 'sheet' ? styles.sheet : styles.dialog, { maxWidth, opacity: variant === 'sheet' ? 1 : progress, transform: [{ translateY }] }]}>
            {variant === 'sheet' && <View style={styles.grabber} />}
            <View style={styles.header}>
              <View style={{ flex: 1 }}>
                {!!title && <Text style={styles.title} accessibilityRole="header">{title}</Text>}
                {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
              </View>
              <Pressable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="Tutup" hitSlop={6}>
                <Ionicons name="close" size={22} color={theme.colors.textMuted} />
              </Pressable>
            </View>
            <ScrollView style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{children}</ScrollView>
            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </Animated.View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  overlay: { backgroundColor: theme.colors.overlay },
  sheetHost: { justifyContent: 'flex-end', alignItems: 'center' },
  centerHost: { justifyContent: 'center', alignItems: 'center', padding: 20 },
  sheet: { width: '100%', maxHeight: '88%', backgroundColor: theme.colors.surface, borderTopLeftRadius: theme.radius.xl, borderTopRightRadius: theme.radius.xl, paddingHorizontal: 20, paddingBottom: 24, ...theme.shadow.md },
  dialog: { width: '100%', maxHeight: '90%', backgroundColor: theme.colors.surface, borderRadius: theme.radius.xl, padding: 20, ...theme.shadow.md },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: theme.colors.border, marginTop: 10, marginBottom: 6 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingTop: 8, marginBottom: 12 },
  title: { ...theme.type.h2, color: theme.colors.text },
  subtitle: { ...theme.type.bodySm, color: theme.colors.textMuted, marginTop: 4 },
  close: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: -8, marginRight: -8 },
  footer: { flexDirection: 'row', gap: 10, marginTop: 14 },
});
