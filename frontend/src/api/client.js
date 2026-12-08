import axios from 'axios';
import { STORAGE_KEYS } from '../constants';
import { clearSessionCaches } from './catalogCache';

const client = axios.create({
  baseURL: '/api/v1',
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 15000,
});

export const AUTH_SESSION_EVENT = 'ceramic-auth-session';
let sessionRevision = 0;
let pendingRefresh;
let refreshedAccessToken;

export function invalidateAuthRequests() {
  sessionRevision += 1;
  pendingRefresh = null;
  refreshedAccessToken = null;
  clearSessionCaches();
}

function expireSession() {
  invalidateAuthRequests();
  localStorage.removeItem(STORAGE_KEYS.ACCESS_TOKEN);
  localStorage.removeItem(STORAGE_KEYS.REFRESH_TOKEN);
  localStorage.removeItem(STORAGE_KEYS.USER_INFO);
  window.dispatchEvent(new Event(AUTH_SESSION_EVENT));
}

function refreshAccess(revision, refreshToken) {
  if (pendingRefresh) return pendingRefresh;

  const sessionUser = localStorage.getItem(STORAGE_KEYS.USER_INFO);
  const exchange = async () => {
    if (revision !== sessionRevision) throw new axios.CanceledError('Phiên đăng nhập đã thay đổi');
    const storedRefreshToken = localStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN);
    if (storedRefreshToken !== refreshToken) {
      const storedAccessToken = localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
      if (storedRefreshToken && storedAccessToken && localStorage.getItem(STORAGE_KEYS.USER_INFO) === sessionUser) {
        refreshedAccessToken = storedAccessToken;
        return;
      }
      throw new axios.CanceledError('Phiên đăng nhập đã thay đổi');
    }

    const { data } = await axios.post(`${client.defaults.baseURL}/auth/refresh`, { refreshToken }, {
      timeout: client.defaults.timeout,
    });

    if (revision !== sessionRevision || localStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN) !== refreshToken) {
      throw new axios.CanceledError('Phiên đăng nhập đã thay đổi');
    }
    const tokens = data?.data;
    if (!tokens?.accessToken || !tokens?.refreshToken) throw new Error('Phản hồi làm mới phiên không hợp lệ');
    localStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, tokens.accessToken);
    localStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, tokens.refreshToken);
    refreshedAccessToken = tokens.accessToken;
    window.dispatchEvent(new Event(AUTH_SESSION_EVENT));
  };

  const exchangeRequest = navigator.locks?.request
    ? navigator.locks.request('ceramic-auth-refresh', exchange)
    : exchange();
  const request = exchangeRequest
    .catch((error) => {
      if (
        [401, 403].includes(error.response?.status) &&
        revision === sessionRevision &&
        localStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN) === refreshToken
      ) expireSession();
      throw error;
    })
    .finally(() => {
      if (pendingRefresh === request) pendingRefresh = null;
    });

  pendingRefresh = request;
  return request;
}

// Request Interceptor: Tự động đính kèm JWT Bearer Token
client.interceptors.request.use(
  (config) => {
    if (config.authRevision != null && config.authRevision !== sessionRevision) {
      throw new axios.CanceledError('Phiên đăng nhập đã thay đổi');
    }
    const token = localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
    config.authRevision = sessionRevision;
    config.sentAccessToken = token;
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor: Trích xuất response.data và bắt lỗi xác thực
client.interceptors.response.use(
  (response) => {
    if (response.config.sentAccessToken && response.config.authRevision !== sessionRevision) {
      throw new axios.CanceledError('Phiên đăng nhập đã thay đổi');
    }
    // Trả trực tiếp payload data từ backend { success: true, data: ... }
    return response.data;
  },
  async (error) => {
    const config = error.config;
    if (
      error.response?.status !== 401 || !config?.sentAccessToken ||
      config.authRevision !== sessionRevision || config.url?.startsWith('/auth/')
    ) throw error;

    const currentToken = localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
    if (config.sentAccessToken !== currentToken) {
      if (currentToken && currentToken === refreshedAccessToken && !config.authRetried) {
        config.authRetried = true;
        return client(config);
      }
      throw error;
    }

    const refreshToken = localStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN);
    if (config.authRetried || !refreshToken) {
      expireSession();
      throw error;
    }

    config.authRetried = true;
    await refreshAccess(config.authRevision, refreshToken);
    return client(config);
  }
);

export default client;
