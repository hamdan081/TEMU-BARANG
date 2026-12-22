import React, { useEffect, useRef } from 'react';
import { Animated } from 'react-native';
import { easeOut, useReduceMotion } from './motion';

/**
 * Transisi halus antar-layar tanpa pernah membuat layar blank putih (opacity mulai dari 0.92).
 */
export default function ScreenTransition({ screenKey, children, style }) {
  const reduce = useReduceMotion();
  const progress = useRef(new Animated.Value(1)).current;
  const isFirstRef = useRef(true);

  useEffect(() => {
    if (isFirstRef.current) {
      isFirstRef.current = false;
      return undefined;
    }
    if (reduce) {
      progress.setValue(1);
      return undefined;
    }
    progress.setValue(0);
    const a = Animated.timing(progress, {
      toValue: 1,
      duration: 140,
      easing: easeOut,
      useNativeDriver: true,
    });
    a.start();
    return () => a.stop();
  }, [screenKey, reduce]);

  const opacity = progress.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] });
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [4, 0] });
  return (
    <Animated.View style={[{ flex: 1 }, style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}
