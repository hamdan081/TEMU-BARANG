export const DEFAULT_PREFERENCES = Object.freeze({
  compactMode: false,
  displayName: '',
  displayNameUserId: null,
});

export function normalizePreferences(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const displayName = typeof source.displayName === 'string'
    ? source.displayName.trim().slice(0, 60)
    : '';

  return {
    compactMode: source.compactMode === true,
    displayName,
    displayNameUserId: source.displayNameUserId === null || source.displayNameUserId === undefined
      ? null
      : String(source.displayNameUserId),
  };
}

/** Use a local display-name override only for the account that saved it. */
export function getDisplayNameForUser(preferences, user) {
  const normalized = normalizePreferences(preferences);
  const fallback = String(user?.name || 'Mahasiswa');
  if (!user?.id || normalized.displayNameUserId !== String(user.id) || !normalized.displayName) {
    return fallback;
  }
  return normalized.displayName;
}
