import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  apiRequest,
  getStoredToken,
  setAuthFailureHandler,
  setStoredToken,
} from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authNotice, setAuthNotice] = useState('');

  const logout = useCallback((notice = '') => {
    setStoredToken('');
    setUser(null);
    if (typeof notice === 'string' && notice.trim()) {
      setAuthNotice(notice.trim());
    }
  }, []);

  const clearAuthNotice = useCallback(() => {
    setAuthNotice('');
  }, []);

  useEffect(() => {
    setAuthFailureHandler((message) => {
      logout(message || 'Phiên đăng nhập không hợp lệ hoặc tài khoản đã bị thay đổi trạng thái.');
    });
    return () => setAuthFailureHandler(null);
  }, [logout]);

  const refreshMe = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return null;
    }
    try {
      const data = await apiRequest('/auth/me', {
        onUnauthorized: (msg) => logout(msg),
      });
      setUser(data.user);
      return data.user;
    } catch (err) {
      logout(err?.message || '');
      return null;
    } finally {
      setLoading(false);
    }
  }, [logout]);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const login = useCallback(async (identifier, password) => {
    const data = await apiRequest('/auth/login', {
      method: 'POST',
      body: { identifier, password },
    });
    setStoredToken(data.token);
    setAuthNotice('');
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (payload) => {
    const data = await apiRequest('/auth/register', {
      method: 'POST',
      body: payload,
    });
    setStoredToken(data.token);
    setAuthNotice('');
    setUser(data.user);
    return data;
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, loading, authNotice, clearAuthNotice, login, register, logout, refreshMe }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth phải được dùng trong AuthProvider');
  return ctx;
}
