import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { authApi, userApi } from '../api';
import { STORAGE_KEYS, ROLES, ADMIN_PORTAL_ROLES } from '../constants';
import { storage } from '../utils/format';
import { AUTH_SESSION_EVENT, invalidateAuthRequests } from '../api/client';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => storage.get(STORAGE_KEYS.USER_INFO, null));
  const [token, setToken] = useState(() => localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN) || null);
  const [sessionStatus, setSessionStatus] = useState('checking');
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const [isSubmittingAuth, setIsSubmittingAuth] = useState(false);
  const profileRequest = useRef(null);
  const userRef = useRef(user);
  useEffect(() => {
    userRef.current = user;
  }, [user]);
  const isLoading = sessionStatus === 'checking' || isSubmittingAuth;

  const retrySessionCheck = useCallback(() => {
    profileRequest.current?.abort();
    setSessionStatus('checking');
    setSessionAttempt((attempt) => attempt + 1);
  }, []);

  useEffect(() => {
    const syncSession = () => {
      const accessToken = localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
      setToken(accessToken);
      if (!accessToken) {
        profileRequest.current?.abort();
        setUser(null);
        setSessionStatus('ready');
      }
    };
    const syncOtherTab = (event) => {
      if (event.key === STORAGE_KEYS.USER_INFO || event.key === null) {
        const storedUser = storage.get(STORAGE_KEYS.USER_INFO, null);
        let previousUser = null;
        try {
          previousUser = JSON.parse(event.oldValue);
        } catch {
          // Hồ sơ cũ không hợp lệ.
        }
        const sessionChanged = event.key === null || storedUser?.id !== previousUser?.id ||
          storedUser?.role !== previousUser?.role;
        if (sessionChanged) invalidateAuthRequests();
        setUser(storedUser);
        syncSession();
        if (sessionChanged && storedUser && localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN)) retrySessionCheck();
      }
      if (event.key === STORAGE_KEYS.ACCESS_TOKEN) syncSession();
    };
    window.addEventListener(AUTH_SESSION_EVENT, syncSession);
    window.addEventListener('storage', syncOtherTab);
    return () => {
      window.removeEventListener(AUTH_SESSION_EVENT, syncSession);
      window.removeEventListener('storage', syncOtherTab);
    };
  }, [retrySessionCheck]);

  // Khởi tạo: kiểm tra token và đồng bộ profile mới nhất từ server
  useEffect(() => {
    const controller = new AbortController();
    profileRequest.current = controller;
    const initializeAuth = async () => {
      const savedToken = localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
      const savedUser = storage.get(STORAGE_KEYS.USER_INFO, null);

      if (savedToken?.startsWith('mock_')) {
        storage.clearAuth();
        setUser(null);
        setToken(null);
      }
      if (!savedToken || !savedUser || savedToken.startsWith('mock_')) {
        setSessionStatus('ready');
        return;
      }

      try {
        const res = await userApi.getProfile({ signal: controller.signal });
        if (controller.signal.aborted) return;
        if (!res?.data?.id || !res.data.role) throw new Error('Dữ liệu hồ sơ không hợp lệ');
        const updatedUser = { ...savedUser, ...res.data };
        setUser(updatedUser);
        storage.set(STORAGE_KEYS.USER_INFO, updatedUser);
        setSessionStatus('ready');
      } catch (err) {
        if (controller.signal.aborted) return;
        console.warn('Phiên đăng nhập không thể làm mới:', err?.message);
        setSessionStatus('error');
      }
    };

    void initializeAuth();
    return () => controller.abort();
  }, [sessionAttempt]);

  /**
   * Đăng nhập người dùng
   */
  const login = useCallback(async ({ email, password }) => {
    setIsSubmittingAuth(true);
    try {
      const res = await authApi.login({ email, password });
      const { user: userData, accessToken, refreshToken } = res.data;

      profileRequest.current?.abort();
      invalidateAuthRequests();
      localStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, accessToken);
      localStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, refreshToken);
      storage.set(STORAGE_KEYS.USER_INFO, userData);

      setToken(accessToken);
      setUser(userData);
      setSessionStatus('ready');
      return userData;
    } finally {
      setIsSubmittingAuth(false);
    }
  }, []);

  /**
   * Đăng ký tài khoản khách hàng mới
   */
  const register = useCallback(async ({ name, email, password }) => {
    setIsSubmittingAuth(true);
    try {
      const res = await authApi.register({ name, email, password });
      return res.data;
    } finally {
      setIsSubmittingAuth(false);
    }
  }, []);

  /**
   * Đăng xuất khỏi hệ thống
   */
  const clearSession = useCallback(() => {
    profileRequest.current?.abort();
    invalidateAuthRequests();
    storage.clearAuth();
    setUser(null);
    setToken(null);
    setSessionStatus('ready');
  }, []);

  const logout = useCallback(async () => {
    const refreshToken = localStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN);
    clearSession();
    if (refreshToken) {
      try {
        await authApi.logout(refreshToken);
      } catch (err) {
        console.warn('Lỗi thu hồi refresh token phía server:', err?.message);
      }
    }

  }, [clearSession]);

  /**
   * Cập nhật thông tin profile khi người dùng đổi tên/avatar
   */
  const updateProfile = useCallback(async (data) => {
    const res = await userApi.updateProfile(data);
    if (res?.data) {
      const updatedUser = { ...(userRef.current || {}), ...res.data };
      setUser(updatedUser);
      storage.set(STORAGE_KEYS.USER_INFO, updatedUser);
      return updatedUser;
    }
  }, []);

  /**
   * Đồng bộ lại thông tin profile
   */
  const refreshProfile = useCallback(async () => {
    try {
      const res = await userApi.getProfile();
      if (res?.data) {
        const updatedUser = { ...(userRef.current || {}), ...res.data };
        setUser(updatedUser);
        storage.set(STORAGE_KEYS.USER_INFO, updatedUser);
        return updatedUser;
      }
    } catch (e) {
      console.error('refreshProfile error:', e);
    }
  }, []);

  // Các cờ tiện ích kiểm tra phân quyền
  const isAuthenticated = Boolean(token && user);
  const isAdmin = user?.role === ROLES.ADMIN;
  const isStaff = user?.role === ROLES.STAFF;
  const isCustomer = user?.role === ROLES.CUSTOMER;
  const canAccessAdminPortal = isAuthenticated && sessionStatus === 'ready' && ADMIN_PORTAL_ROLES.includes(user.role);

  const value = {
    user,
    token,
    isAuthenticated,
    isLoading,
    sessionStatus,
    retrySessionCheck,
    isAdmin,
    isStaff,
    isCustomer,
    canAccessAdminPortal,
    login,
    register,
    logout,
    clearSession,
    updateProfile,
    refreshProfile,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export default AuthContext;
