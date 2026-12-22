import React, { memo, useEffect, useRef } from 'react';
import { Animated } from 'react-native';
import { easeOut, useReduceMotion } from './motion';

/**
 * Animasi masuk kartu daftar yang tetap terlihat sejak frame pertama (opacity 0.72 -> 1)
 * agar tidak menimbulkan kedipan kosong saat berpindah tab.
 */
function FadeIn({ children, index = 0, offset = 5, duration = 150, style, animationKey }) {
  const reduce = useReduceMotion();
  const animate = index < 6;
  const progress = useRef(new Animated.Value(animate ? 0 : 1)).current;

  useEffect(() => {
    if (!animate) return undefined;
    if (reduce) {
      progress.setValue(1);
      return undefined;
    }
    progress.setValue(0);
    const a = Animated.timing(progress, {
      toValue: 1,
      duration,
      delay: index * 18,
      easing: easeOut,
      useNativeDriver: true,
    });
    a.start();
    return () => a.stop();
  }, [reduce, animationKey]);

  const opacity = progress.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1] });
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [offset, 0] });
  return (
    <Animated.View style={[style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

export default memo(FadeIn);
