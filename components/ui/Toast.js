import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { easeOut, lightHaptic, useReduceMotion } from './motion';
import { theme } from '../../theme';

const ToastContext = createContext({ show: () => {} });
export const useToast = () => useContext(ToastContext);

const KIND = {
  success: { icon: 'checkmark-circle', fg: theme.colors.success, bg: theme.colors.successSoft },
  error: { icon: 'alert-circle', fg: theme.colors.danger, bg: theme.colors.dangerSoft },
  info: { icon: 'information-circle', fg: theme.colors.primary, bg: theme.colors.primarySoft },
  warning: { icon: 'warning', fg: theme.colors.warning, bg: theme.colors.warningSoft },
};

/** Toast global: slide + fade, otomatis hilang 2,8 detik, ketuk untuk menutup. */
export function ToastProvider({ children, bottomOffset = 92 }) {
  const [toast, setToast] = useState(null);
  const progress = useRef(new Animated.Value(0)).current;
  const timer = useRef(null);
  const reduce = useReduceMotion();

  const hide = useCallback(() => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    Animated.timing(progress, { toValue: 0, duration: reduce ? 0 : theme.motion.base, useNativeDriver: true }).start(({ finished }) => { if (finished) setToast(null); });
  }, [reduce]);

  const show = useCallback((message, kind = 'success', duration = 2800) => {
    if (!message) return;
    if (timer.current) clearTimeout(timer.current);
    setToast({ message: String(message), kind, id: Date.now() });
    if (kind === 'success' || kind === 'error') lightHaptic(kind);
    progress.setValue(0);
    Animated.timing(progress, { toValue: 1, duration: reduce ? 0 : theme.motion.base, easing: easeOut, useNativeDriver: true }).start();
    timer.current = setTimeout(hide, duration);
  }, [hide, reduce]);

  useEffect(() => () => timer.current && clearTimeout(timer.current), []);
  const value = useMemo(() => ({ show, hide }), [show, hide]);
  const k = KIND[toast?.kind] || KIND.info;
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [24, 0] });

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast && (
        <View pointerEvents="box-none" style={[styles.host, { bottom: bottomOffset }]}>
          <Animated.View style={{ opacity: progress, transform: [{ translateY }], width: '100%', maxWidth: 560 }}>
            <Pressable onPress={hide} accessibilityRole="alert" accessibilityLiveRegion="polite" accessibilityHint="Ketuk untuk menutup" style={[styles.toast, { borderLeftColor: k.fg }]}>
              <View style={[styles.iconWrap, { backgroundColor: k.bg }]}><Ionicons name={k.icon} size={20} color={k.fg} /></View>
              <Text style={styles.text} numberOfLines={3}>{toast.message}</Text>
            </Pressable>
          </Animated.View>
        </View>
      )}
    </ToastContext.Provider>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: 16, right: 16, alignItems: 'center', zIndex: 999, elevation: 20 },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: theme.colors.surface, borderRadius: theme.radius.md, borderLeftWidth: 4, paddingVertical: 12, paddingHorizontal: 14, ...theme.shadow.md },
  iconWrap: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, ...theme.type.bodySm, color: theme.colors.text, fontWeight: '600' },
});
