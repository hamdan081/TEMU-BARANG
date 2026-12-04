import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { getAppStateTransition } from '../utils/appLifecycle.mjs';

/**
 * Week 12 Task 03 — App Lifecycle.
 * Subscribe ke AppState, tangani transisi status, lalu remove listener saat unmount.
 */
export default function useAppLifecycle({ onChange, onForeground, onBackground } = {}) {
  const initialState = AppState.currentState || 'active';
  const [appState, setAppState] = useState(initialState);
  const stateRef = useRef(initialState);
  const callbacksRef = useRef({ onChange, onForeground, onBackground });

  // Callback terbaru tetap dipakai tanpa memasang listener baru setiap render.
  callbacksRef.current = { onChange, onForeground, onBackground };

  useEffect(() => {
    if (Platform.OS === 'web') return undefined;

    const subscription = AppState.addEventListener('change', nextState => {
      const previousState = stateRef.current;
      const transition = getAppStateTransition(previousState, nextState);
      if (!transition.changed) return;

      stateRef.current = nextState;
      setAppState(nextState);
      callbacksRef.current.onChange?.(nextState, previousState);

      if (transition.enteredForeground) {
        callbacksRef.current.onForeground?.(nextState, previousState);
      }
      if (transition.enteredBackground) {
        callbacksRef.current.onBackground?.(nextState, previousState);
      }
    });

    return () => subscription?.remove?.();
  }, []);

  return {
    appState,
    isActive: appState === 'active',
  };
}
