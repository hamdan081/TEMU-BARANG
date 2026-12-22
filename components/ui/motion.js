import { useEffect, useState } from 'react';
import { AccessibilityInfo, Easing, Platform, Vibration } from 'react-native';

export const easeOut = Easing.out(Easing.cubic);

/** Mengikuti pengaturan "Kurangi gerakan" perangkat. */
export function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled?.().then(v => { if (active) setReduce(Boolean(v)); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', v => setReduce(Boolean(v)));
    return () => { active = false; sub?.remove?.(); };
  }, []);
  return reduce;
}

/** Haptic ringan memakai Vibration bawaan (tanpa dependensi baru). */
export function lightHaptic(kind = 'tap') {
  if (Platform.OS === 'web') return;
  try { Vibration.vibrate(kind === 'success' ? 18 : kind === 'error' ? [0, 30, 60, 30] : 10); } catch {}
}
