import React, { memo, useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useReduceMotion } from './motion';
import { theme } from '../../theme';

export const SkeletonBlock = memo(function SkeletonBlock({ style, pulse }) {
  return <Animated.View style={[styles.block, style, pulse && { opacity: pulse }]} />;
});

function usePulse() {
  const reduce = useReduceMotion();
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduce) { pulse.setValue(1); return undefined; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 0.5, duration: 450, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 450, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [reduce]);
  return pulse;
}

/** Kartu placeholder berbentuk ItemCard. */
function SkeletonCard({ count = 3 }) {
  const pulse = usePulse();
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Memuat laporan">
      {Array.from({ length: count }).map((_, i) => (
        <View key={i} style={styles.card}>
          <SkeletonBlock pulse={pulse} style={styles.thumb} />
          <View style={{ flex: 1, gap: 8 }}>
            <SkeletonBlock pulse={pulse} style={{ height: 14, width: '70%' }} />
            <SkeletonBlock pulse={pulse} style={{ height: 11, width: '50%' }} />
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <SkeletonBlock pulse={pulse} style={{ height: 20, width: 64, borderRadius: 8 }} />
              <SkeletonBlock pulse={pulse} style={{ height: 20, width: 90, borderRadius: 8 }} />
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

export default memo(SkeletonCard);

const styles = StyleSheet.create({
  block: { backgroundColor: theme.colors.skeleton, borderRadius: 6 },
  card: { flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg, borderWidth: 1, borderColor: theme.colors.border, padding: 12, marginBottom: 10 },
  thumb: { width: 76, height: 76, borderRadius: 12 },
});
