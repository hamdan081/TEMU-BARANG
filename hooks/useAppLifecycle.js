import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { getAppStateTransition, normalizeAppState } from '../utils/appLifecycle.mjs';

/**
 * Week 12 Task 03 — App Lifecycle.
 * Subscribe ke AppState, simpan status pada React state, tangani transisi
 * active ⇄ inactive/background, lalu remove listener saat unmount.
 *
 * `terminated` tidak didengarkan di sini: ketika proses dihentikan, listener ikut berhenti.
 */
export default function useAppLifecycle({ onChange, onForeground, onBackground } = {}) {
  const initialState = normalizeAppState(AppState.currentState || 'active');
  const [lifecycle, setLifecycle] = useState({
    appState: initialState,
    previousAppState: null,
    lastChangedAt: null,
  });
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
      setLifecycle({ appState: nextState, previousAppState: previousState, lastChangedAt: Date.now() });
      callbacksRef.current.onChange?.(nextState, previousState);

      if (transition.enteredForeground) {
        callbacksRef.current.onForeground?.(nextState, previousState);
      }
      if (transition.enteredBackground) {
        callbacksRef.current.onBackground?.(nextState, previousState);
      }
    });

    // Cleanup wajib: cegah listener ganda ketika komponen dilepas atau di-remount.
    return () => subscription?.remove?.();
  }, []);

  return {
    ...lifecycle,
    isActive: lifecycle.appState === 'active',
  };
}
