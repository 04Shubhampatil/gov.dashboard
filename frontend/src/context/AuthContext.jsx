import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authApi } from '../api/auth';
import { useLocation } from 'react-router-dom';
import { homeOf, loginPathOf, portalOfPath, tokenStore } from '../api/tokenStore';
import { setAuthFailureHandler } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  // Which panel this page belongs to: /gp/... = gram panchayat panel, everything else = admin panel.
  // Each panel keeps its own session; both sign in on /login.
  const { pathname } = useLocation();
  const portal = portalOfPath(pathname);
  tokenStore.setPortal(portal);
  const [user, setUser] = useState(null);
  const [permissions, setPermissions] = useState({});
  const [loading, setLoading] = useState(true);
  // Panel whose session check has finished. Until it equals `portal`, the page is still loading — otherwise
  // the first render after moving from /login to /gp/... would see the login page's "no user" and bounce back.
  const [doneFor, setDoneFor] = useState(null);

  const reset = useCallback(() => {
    setUser(null);
    setPermissions({});
  }, []);

  // Restore this panel's session on load (and when moving between panels).
  useEffect(() => {
    reset();
    setLoading(true);
    setAuthFailureHandler(() => {
      reset();
      const target = loginPathOf(portalOfPath(window.location.pathname));
      if (window.location.pathname !== target) window.location.assign(target);
    });
    if (!tokenStore.getAccess() && !tokenStore.getRefresh()) {
      setLoading(false);
      setDoneFor(portal);
      return;
    }
    // Only a real 401 ends the session. Network errors / 5xx (API restarting, deploy, brief outage)
    // are retried with back-off and the stored tokens are kept, so users are not logged out by a hiccup.
    let cancelled = false;
    const RETRY_DELAYS = [1000, 2000, 3000, 5000, 8000];
    const restore = async (attempt = 0) => {
      try {
        const d = await authApi.me();
        if (cancelled) return;
        setUser(d.user);
        setPermissions(d.permissions || {});
        setLoading(false);
      setDoneFor(portal);
      } catch (err) {
        if (cancelled) return;
        if (err?.response?.status === 401) {
          tokenStore.clear();
          reset();
          setLoading(false);
      setDoneFor(portal);
        } else if (attempt < RETRY_DELAYS.length) {
          setTimeout(() => restore(attempt + 1), RETRY_DELAYS[attempt]);
        } else {
          reset(); // give up for now; tokens stay, so a reload restores the session once the API is back
          setLoading(false);
      setDoneFor(portal);
        }
      }
    };
    restore();
    return () => {
      cancelled = true;
    };
  }, [reset, portal]);

  /** Signs in on the single login page; the server picks the panel from the role. Returns { user, portal, home }. */
  const login = useCallback(async (loginId, password) => {
    const d = await authApi.login(loginId, password);
    const signedPortal = d.portal === 'gp' ? 'gp' : 'admin';
    tokenStore.setPortal(signedPortal);
    tokenStore.set(d.tokens);
    if (signedPortal === portal) {
      setUser(d.user);
      setPermissions(d.permissions || {});
      setDoneFor(portal);
    }
    // other panel: its pages restore the session from the stored tokens after the redirect
    return { user: d.user, portal: signedPortal, home: homeOf(signedPortal) };
  }, [portal]);

  const logout = useCallback(async () => {
    const refreshToken = tokenStore.getRefresh();
    try {
      if (refreshToken) await authApi.logout(refreshToken);
    } catch {
      /* ignore — token may already be invalid */
    }
    tokenStore.clear();
    reset();
  }, [reset]);

  /** True when the current role may perform `action` on `moduleKey`. `moduleKey` null = any logged-in user. */
  const can = useCallback(
    (moduleKey, action = 'list') => {
      if (!user) return false;
      if (!moduleKey) return true;
      if (permissions['*']?.[action]) return true;
      return Boolean(permissions[moduleKey]?.[action]);
    },
    [user, permissions]
  );

  const busy = loading || doneFor !== portal;
  const value = useMemo(
    () => ({ user, permissions, loading: busy, login, logout, can, setUser, portal, loginPath: loginPathOf(portal) }),
    [user, permissions, busy, login, logout, can, portal]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
