import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { api } from '../api/client';

const AuthContext = createContext(null);

const AUTH_TOKEN_KEY = 'blx_auth_token';
const LAST_ACTIVITY_KEY = 'blx_last_activity';
const SESSION_EXPIRED_KEY = 'blx_session_expired';
const SESSION_EXPIRED_MESSAGE = 'Your session has expired. Please log in again.';
const INACTIVITY_TIMEOUT_MS = 60 * 60 * 1000; // 60 minutes
const ACTIVITY_PING_INTERVAL_MS = 2 * 60 * 1000; // 2 minutes
const ACTIVITY_WRITE_THROTTLE_MS = 1000;

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem(AUTH_TOKEN_KEY));
  const [loading, setLoading] = useState(true);
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState(() =>
    localStorage.getItem(SESSION_EXPIRED_KEY) ? SESSION_EXPIRED_MESSAGE : ''
  );

  const timeoutRef = useRef(null);
  const lastWriteRef = useRef(0);
  const lastPingRef = useRef(0);
  const expiringRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const handleSessionExpired = useCallback(async ({ notifyBackend = true } = {}) => {
    if (expiringRef.current) return;
    expiringRef.current = true;
    clearTimers();

    const currentToken = localStorage.getItem(AUTH_TOKEN_KEY);
    if (notifyBackend && currentToken) {
      await api.logout();
    }

    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(LAST_ACTIVITY_KEY);
    localStorage.setItem(SESSION_EXPIRED_KEY, '1');
    setSessionExpiredMessage(SESSION_EXPIRED_MESSAGE);
    setToken(null);
    setUser(null);
    expiringRef.current = false;
  }, [clearTimers]);

  const scheduleExpiryCheck = useCallback((lastActivityMs) => {
    clearTimers();
    const elapsed = Date.now() - lastActivityMs;
    const remaining = INACTIVITY_TIMEOUT_MS - elapsed;
    if (remaining <= 0) {
      handleSessionExpired({ notifyBackend: true });
      return;
    }
    timeoutRef.current = setTimeout(() => {
      const latest = Number(localStorage.getItem(LAST_ACTIVITY_KEY) || 0);
      if (!latest || Date.now() - latest >= INACTIVITY_TIMEOUT_MS) {
        handleSessionExpired({ notifyBackend: true });
      } else {
        scheduleExpiryCheck(latest);
      }
    }, remaining);
  }, [clearTimers, handleSessionExpired]);

  useEffect(() => {
    let active = true;
    async function verifyUser() {
      if (token) {
        try {
          const staffUser = await api.getMe();
          if (!active) return;
          setUser(staffUser);
          localStorage.removeItem(SESSION_EXPIRED_KEY);
          setSessionExpiredMessage('');
          if (!localStorage.getItem(LAST_ACTIVITY_KEY)) {
            localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
          }
          lastPingRef.current = Date.now();
        } catch (err) {
          if (!active) return;
          localStorage.removeItem(AUTH_TOKEN_KEY);
          localStorage.removeItem(LAST_ACTIVITY_KEY);
          localStorage.setItem(SESSION_EXPIRED_KEY, '1');
          setSessionExpiredMessage(SESSION_EXPIRED_MESSAGE);
          setToken(null);
          setUser(null);
        }
      }
      if (active) setLoading(false);
    }
    verifyUser();
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (!user || !token) {
      clearTimers();
      return;
    }

    const storedActivity = Number(localStorage.getItem(LAST_ACTIVITY_KEY) || 0);
    const initialActivity = storedActivity || Date.now();
    if (!storedActivity) {
      localStorage.setItem(LAST_ACTIVITY_KEY, String(initialActivity));
    }

    if (Date.now() - initialActivity >= INACTIVITY_TIMEOUT_MS) {
      handleSessionExpired({ notifyBackend: true });
      return;
    }

    scheduleExpiryCheck(initialActivity);

    const recordActivity = ({ fromApi = false } = {}) => {
      const now = Date.now();
      const latestStored = Number(localStorage.getItem(LAST_ACTIVITY_KEY) || 0);
      if (latestStored && now - latestStored >= INACTIVITY_TIMEOUT_MS) {
        handleSessionExpired({ notifyBackend: true });
        return;
      }

      if (now - lastWriteRef.current >= ACTIVITY_WRITE_THROTTLE_MS) {
        lastWriteRef.current = now;
        localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
        scheduleExpiryCheck(now);
      }

      if (fromApi) {
        lastPingRef.current = now;
      } else if (now - lastPingRef.current >= ACTIVITY_PING_INTERVAL_MS) {
        lastPingRef.current = now;
        api.refreshSession().catch(() => {
          // 401 is handled globally via blx:session-expired event
        });
      }
    };

    const handleUiActivity = () => recordActivity({ fromApi: false });
    const handleApiActivity = () => recordActivity({ fromApi: true });
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        const latest = Number(localStorage.getItem(LAST_ACTIVITY_KEY) || 0);
        if (latest && Date.now() - latest >= INACTIVITY_TIMEOUT_MS) {
          handleSessionExpired({ notifyBackend: true });
        } else if (latest) {
          scheduleExpiryCheck(latest);
        }
      }
    };

    const handleStorage = (e) => {
      if (e.key === AUTH_TOKEN_KEY && !e.newValue) {
        clearTimers();
        if (localStorage.getItem(SESSION_EXPIRED_KEY)) {
          setSessionExpiredMessage(SESSION_EXPIRED_MESSAGE);
        } else {
          setSessionExpiredMessage('');
        }
        setToken(null);
        setUser(null);
      } else if (e.key === LAST_ACTIVITY_KEY && e.newValue) {
        const syncedTime = Number(e.newValue);
        if (!Number.isNaN(syncedTime)) {
          scheduleExpiryCheck(syncedTime);
        }
      }
    };

    const handleExpiredEvent = () => {
      handleSessionExpired({ notifyBackend: false });
    };

    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click'];
    events.forEach((evt) => window.addEventListener(evt, handleUiActivity, { passive: true }));
    window.addEventListener('blx:api-activity', handleApiActivity);
    window.addEventListener('blx:session-expired', handleExpiredEvent);
    window.addEventListener('storage', handleStorage);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Fallback periodic check in case browser throttles long setTimeout in background tabs
    const intervalId = setInterval(() => {
      const latest = Number(localStorage.getItem(LAST_ACTIVITY_KEY) || 0);
      if (latest && Date.now() - latest >= INACTIVITY_TIMEOUT_MS) {
        handleSessionExpired({ notifyBackend: true });
      }
    }, 15000);

    return () => {
      clearTimers();
      clearInterval(intervalId);
      events.forEach((evt) => window.removeEventListener(evt, handleUiActivity));
      window.removeEventListener('blx:api-activity', handleApiActivity);
      window.removeEventListener('blx:session-expired', handleExpiredEvent);
      window.removeEventListener('storage', handleStorage);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [user, token, clearTimers, scheduleExpiryCheck, handleSessionExpired]);

  const login = async (email, password) => {
    const data = await api.login(email, password);
    const now = Date.now();
    localStorage.removeItem(SESSION_EXPIRED_KEY);
    localStorage.setItem(AUTH_TOKEN_KEY, data.token);
    localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
    lastPingRef.current = now;
    setSessionExpiredMessage('');
    setToken(data.token);
    setUser(data.user);
    return data.user;
  };

  const logout = async () => {
    clearTimers();
    await api.logout();
    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(LAST_ACTIVITY_KEY);
    localStorage.removeItem(SESSION_EXPIRED_KEY);
    setSessionExpiredMessage('');
    setToken(null);
    setUser(null);
  };

  const clearSessionExpiredMessage = useCallback(() => {
    localStorage.removeItem(SESSION_EXPIRED_KEY);
    setSessionExpiredMessage('');
  }, []);

  const isAdmin = user?.role === 'ADMIN';
  const isEmployee = user?.role === 'EMPLOYEE';

  return (
    <AuthContext.Provider value={{ 
      user, 
      token, 
      isAuthenticated: !!user, 
      isAdmin, 
      isEmployee, 
      login, 
      logout, 
      loading,
      sessionExpiredMessage,
      clearSessionExpiredMessage,
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
