import axios from 'axios';
import { tokenStore } from './tokenStore';

export const API_BASE = import.meta.env.VITE_API_URL || '/api/v1';

const client = axios.create({
  baseURL: API_BASE,
  headers: { 'Content-Type': 'application/json' },
});

client.interceptors.request.use((config) => {
  const token = tokenStore.getAccess();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let refreshPromise = null;
let onAuthFailure = () => {};

/** Register a callback that runs when the session can no longer be refreshed. */
export function setAuthFailureHandler(fn) {
  onAuthFailure = fn;
}

/**
 * `usedAccess` = the access token the server refused. Tabs of one browser share the stored tokens, so they refresh one
 * at a time; a tab that had to wait finds the new token already there and uses it.
 */
function refreshTokens(usedAccess) {
  const run = async () => {
    const stored = tokenStore.getAccess();
    if (stored && usedAccess && stored !== usedAccess) return stored;
    return requestTokens();
  };
  return navigator.locks ? navigator.locks.request(`gd-refresh-${tokenStore.getPortal()}`, run) : run();
}

async function requestTokens() {
  const refreshToken = tokenStore.getRefresh();
  if (!refreshToken) throw new Error('No refresh token');
  // plain axios: no interceptors, so a failing refresh cannot loop
  const res = await axios.post(`${API_BASE}/auth/refresh`, { refreshToken });
  const tokens = res.data?.data?.tokens;
  if (!tokens?.accessToken) throw new Error('Invalid refresh response');
  tokenStore.set(tokens);
  return tokens.accessToken;
}

client.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    const status = error.response?.status;
    const code = error.response?.data?.error?.code;
    const isAuthCall = original?.url?.includes('/auth/login') || original?.url?.includes('/auth/refresh');

    if (status === 401 && !original._retry && !isAuthCall && tokenStore.getRefresh()) {
      original._retry = true;
      try {
        // one refresh in flight; concurrent 401s wait on the same promise
        refreshPromise = refreshPromise || refreshTokens(String(original.headers?.Authorization || '').slice(7)).finally(() => { refreshPromise = null; });
        const newToken = await refreshPromise;
        original.headers.Authorization = `Bearer ${newToken}`;
        return client(original);
      } catch (e) {
        // Log out only if the server rejected the refresh token; keep the session on network/5xx errors.
        if (e?.response?.status === 401) {
          tokenStore.clear();
          onAuthFailure();
        }
        return Promise.reject(error);
      }
    }
    if (status === 401 && code !== 'TOKEN_EXPIRED' && !isAuthCall) {
      tokenStore.clear();
      onAuthFailure();
    }
    return Promise.reject(error);
  }
);

/** Unwrap the `{ success, data, meta }` envelope. */
export const unwrap = (res) => res.data?.data;
export const unwrapList = (res) => ({ data: res.data?.data || [], meta: res.data?.meta || {} });

/** Normalise an axios error into `{ code, message, details }`. */
export function apiError(err) {
  const e = err?.response?.data?.error;
  // requestId: the number to look up in Error नोंदी
  if (e) return { code: e.code, message: e.requestId ? `${e.message} (त्रुटी क्र. ${e.requestId})` : e.message, details: e.details || [] };
  if (err?.response) return { code: 'HTTP_' + err.response.status, message: err.message, details: [] };
  return { code: 'NETWORK_ERROR', message: 'सर्व्हरशी संपर्क होऊ शकला नाही (Network error)', details: [] };
}

export default client;
