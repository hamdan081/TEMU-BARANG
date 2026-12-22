import React, { memo, useRef } from 'react';
import { Animated, Pressable, StyleSheet } from 'react-native';
import { useReduceMotion } from './motion';

/** Pressable dengan efek tekan (scale 0.97 + opacity) via native driver. */
function PressableScale({ children, style, onPressIn, onPressOut, disabled, scaleTo = 0.97, ...rest }) {
  const scale = useRef(new Animated.Value(1)).current;
  const reduce = useReduceMotion();
  const animate = to => {
    if (reduce) return;
    Animated.spring(scale, { toValue: to, useNativeDriver: true, speed: 40, bounciness: to === 1 ? 6 : 0 }).start();
  };
  const flat = StyleSheet.flatten(style) || {};
  const { margin, marginTop, marginBottom, marginLeft, marginRight, marginVertical, marginHorizontal, flex, alignSelf, width, minWidth, maxWidth, ...inner } = flat;
  const outer = { margin, marginTop, marginBottom, marginLeft, marginRight, marginVertical, marginHorizontal, flex, alignSelf, width, minWidth, maxWidth };
  Object.keys(outer).forEach(k => outer[k] === undefined && delete outer[k]);
  return (
    <Animated.View style={[outer, { transform: [{ scale }] }]}>
      <Pressable
        {...rest}
        disabled={disabled}
        onPressIn={e => { animate(scaleTo); onPressIn?.(e); }}
        onPressOut={e => { animate(1); onPressOut?.(e); }}
        style={({ pressed }) => [inner, (flex !== undefined) && { flex: 1 }, pressed && !disabled && { opacity: 0.9 }]}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

export default memo(PressableScale);
