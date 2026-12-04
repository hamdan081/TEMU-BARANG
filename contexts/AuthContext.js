import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

const AuthContext = createContext(null);

/**
 * Week 12 Task 01 — Global State.
 * Data akun dan nama tampilan dibagikan melalui satu Context Provider.
 * Nama tampilan adalah preferensi UI lokal; nama akun dari backend tetap authUser.name.
 */
export function AuthProvider({ children }) {
  const [authUser, setAuthUserState] = useState(null);
  const [displayName, setDisplayNameState] = useState('');

  const setAuthUser = useCallback(user => {
    setAuthUserState(user || null);
    setDisplayNameState(String(user?.name || ''));
  }, []);

  const setDisplayName = useCallback(value => {
    setDisplayNameState(String(value || '').trim().slice(0, 60));
  }, []);

  const value = useMemo(() => ({
    authUser,
    setAuthUser,
    displayName,
    setDisplayName,
    isAuthenticated: Boolean(authUser),
  }), [authUser, setAuthUser, displayName, setDisplayName]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider.');
  }
  return context;
}
