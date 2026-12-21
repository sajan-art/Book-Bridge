import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, getStoredToken, setStoredToken } from '../lib/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, type = 'success') => {
    const id = Date.now() + Math.random();
    setToast({ id, message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4200);
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!getStoredToken()) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    try {
      const data = await apiRequest('/notifications');
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      // ignore transient poll failures
    }
  }, []);

  const loadSession = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const data = await apiRequest('/auth/me');
      setUser(data.user);
      await refreshNotifications();
    } catch {
      setStoredToken('');
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [refreshNotifications]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  useEffect(() => {
    if (!user) return undefined;
    const timer = setInterval(refreshNotifications, 15000);
    return () => clearInterval(timer);
  }, [user, refreshNotifications]);

  const login = useCallback(
    async (email, password) => {
      const data = await apiRequest('/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      setStoredToken(data.token);
      setUser(data.user);
      await refreshNotifications();
      return data.user;
    },
    [refreshNotifications]
  );

  const register = useCallback(
    async (payload) => {
      const data = await apiRequest('/auth/register', {
        method: 'POST',
        body: payload,
      });
      setStoredToken(data.token);
      setUser(data.user);
      await refreshNotifications();
      return data.user;
    },
    [refreshNotifications]
  );

  const logout = useCallback(() => {
    setStoredToken('');
    setUser(null);
    setNotifications([]);
    setUnreadCount(0);
    showToast('Signed out cleanly.', 'info');
  }, [showToast]);

  const markNotificationRead = useCallback(async (id) => {
    const data = await apiRequest(`/notifications/${id}/read`, { method: 'PATCH' });
    setNotifications((prev) =>
      prev.map((n) => (n._id === id ? { ...n, read: true, readAt: data.notification.readAt } : n))
    );
    setUnreadCount(data.unreadCount ?? 0);
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    await apiRequest('/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
  }, []);

  const value = {
    user,
    loading,
    notifications,
    unreadCount,
    toast,
    showToast,
    clearToast: () => setToast(null),
    login,
    register,
    logout,
    refreshNotifications,
    markNotificationRead,
    markAllNotificationsRead,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
