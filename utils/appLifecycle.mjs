const BACKGROUND_STATES = new Set(['inactive', 'background']);

/** Pure transition helper used by the AppState hook and unit tests. */
export function getAppStateTransition(previousState, nextState) {
  const changed = Boolean(nextState) && nextState !== previousState;
  return {
    changed,
    enteredForeground: changed && nextState === 'active' && previousState !== 'active',
    enteredBackground: changed && previousState === 'active' && BACKGROUND_STATES.has(nextState),
  };
}

export function getAppStateLabel(state) {
  switch (state) {
    case 'active': return 'Aktif (foreground)';
    case 'inactive': return 'Tidak aktif sementara (inactive)';
    case 'background': return 'Latar belakang (background)';
    case 'unknown': return 'Belum diketahui';
    default: return state ? String(state) : 'Belum diketahui';
  }
}
