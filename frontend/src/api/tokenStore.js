/**
 * Tokens are kept per portal, so the admin panel and the gram panchayat panel are separate
 * sessions in the same browser. AuthProvider sets the active portal from the URL.
 * Both panels sign in on the same page, /login.
 */
const KEYS = {
  admin: { access: 'gd_access_token', refresh: 'gd_refresh_token' },
  gp: { access: 'gd_gp_access_token', refresh: 'gd_gp_refresh_token' },
};
let portal = 'admin';

function safeGet(k) {
  try { return localStorage.getItem(k); } catch { return null; }
}
function safeSet(k, v) {
  try { localStorage.setItem(k, v); } catch { /* storage unavailable */ }
}
function safeDel(k) {
  try { localStorage.removeItem(k); } catch { /* storage unavailable */ }
}

/** 'gp' for /gp/... URLs (gram panchayat panel), otherwise 'admin'. */
export const portalOfPath = (pathname = '') => (pathname === '/gp' || pathname.startsWith('/gp/') ? 'gp' : 'admin');
export const loginPathOf = () => '/login';
export const homeOf = (p) => (p === 'gp' ? '/gp/dashboard' : '/dashboard');
/** True when a session of that panel is stored in this browser. */
export const hasSession = (p) => Boolean(safeGet(KEYS[p === 'gp' ? 'gp' : 'admin'].refresh) || safeGet(KEYS[p === 'gp' ? 'gp' : 'admin'].access));

export const tokenStore = {
  setPortal: (p) => {
    portal = p === 'gp' ? 'gp' : 'admin';
  },
  getPortal: () => portal,
  getAccess: () => safeGet(KEYS[portal].access),
  getRefresh: () => safeGet(KEYS[portal].refresh),
  set: ({ accessToken, refreshToken }) => {
    if (accessToken) safeSet(KEYS[portal].access, accessToken);
    if (refreshToken) safeSet(KEYS[portal].refresh, refreshToken);
  },
  clear: () => {
    safeDel(KEYS[portal].access);
    safeDel(KEYS[portal].refresh);
  },
};
