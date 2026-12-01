import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import { egramApi } from '../api/egram';

const KEY = 'gd_gp_id';

const read = () => {
  try {
    return Number(localStorage.getItem(KEY)) || null;
  } catch {
    return null;
  }
};
const write = (id) => {
  try {
    if (id) localStorage.setItem(KEY, String(id));
    else localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
};

const GpContext = createContext(null);

/**
 * The gram panchayat the signed-in user works in (gram panchayat panel only).
 * Users work in one of the GPs assigned to them — the first by default; users with several
 * GPs can switch from the header. The choice is remembered per browser.
 */
export function GpProvider({ children }) {
  const { user, portal } = useAuth();
  const inGp = portal === 'gp' && Boolean(user);
  const assigned = useMemo(() => (inGp ? user?.grampanchayats || [] : []), [inGp, user]);

  const [chosen, setChosen] = useState(read);
  const [gp, setGp] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const gpId = useMemo(() => {
    if (!inGp) return null;
    if (chosen && assigned.some((g) => g.id === chosen)) return chosen;
    return assigned[0]?.id || null;
  }, [inGp, chosen, assigned]);

  useEffect(() => {
    if (!gpId) {
      setGp(null);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    egramApi
      .gp(gpId)
      .then((d) => !cancelled && setGp(d))
      .catch((e) => {
        if (cancelled) return;
        setGp(null);
        setError(e);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [gpId]);

  const setGpId = useCallback((id) => {
    write(id);
    setChosen(id ? Number(id) : null);
  }, []);

  const value = useMemo(
    () => ({ gp, gpId, setGpId, loading, error, assigned, canSwitch: assigned.length > 1 }),
    [gp, gpId, setGpId, loading, error, assigned],
  );
  return <GpContext.Provider value={value}>{children}</GpContext.Provider>;
}

export function useGp() {
  const ctx = useContext(GpContext);
  if (!ctx) throw new Error('useGp must be used inside <GpProvider>');
  return ctx;
}

/** "पुणे | हवेली | कोरेगाव मूळ" — district | taluka | GP. */
export const gpPath = (gp) => (gp ? [gp.districtMr || gp.districtEn, gp.blockMr || gp.blockEn, gp.nameMr || gp.nameEn].filter(Boolean).join(' | ') : '');
