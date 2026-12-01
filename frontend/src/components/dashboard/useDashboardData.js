import { useCallback, useEffect, useMemo, useState } from 'react';
import { dashboardApi } from '../../api/dashboard';
import { showApiError } from '../../utils/notify';
import { DAYS_MR, DAYS_MR_FULL, MONTHS_EN, MONTHS_MR, pct } from './format';

const EMPTY_WEEK = { thisWeek: 0, lastWeek: 0 };

/**
 * Loads GET /dashboard/summary and derives every figure the dashboard shows.
 * Nothing here is invented: each value is either from the response or computed from it.
 */
export default function useDashboardData() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadedAt, setLoadedAt] = useState(null);

  const load = useCallback(() => {
    setRefreshing(true);
    return dashboardApi
      .summary()
      .then((d) => {
        setData(d);
        setError(null);
        setLoadedAt(new Date());
      })
      .catch((e) => setError(showApiError(e, 'डॅशबोर्ड माहिती मिळाली नाही')))
      .finally(() => setRefreshing(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const derived = useMemo(() => {
    const s = data || {};
    const monthlyUsers = s.monthly?.users || [];
    const monthlyGps = s.monthly?.grampanchayats || [];
    const monthly = monthlyUsers.map((m, i) => {
      const mi = Number(m.month.slice(5)) - 1;
      return { key: m.month, label: MONTHS_MR[mi], labelEn: `${MONTHS_EN[mi]} ${m.month.slice(2, 4)}`, users: m.count, gps: monthlyGps[i]?.count ?? 0 };
    });
    const zero = { users: 0, gps: 0, labelEn: '' };
    const thisMonth = monthly[monthly.length - 1] || zero;
    const lastMonth = monthly[monthly.length - 2] || zero;

    const users = s.users ?? 0;
    const active = s.activeUsers ?? 0;
    const inactive = s.inactiveUsers ?? Math.max(0, users - active);
    const pending = s.verificationPending ?? 0;

    const loginDays = (s.loginsByDay || []).map((d) => {
      const wd = new Date(`${d.day}T00:00:00`).getDay();
      return { ...d, label: DAYS_MR[wd], labelFull: DAYS_MR_FULL[wd] };
    });
    const loginTotal = loginDays.reduce((a, d) => a + d.logins, 0);

    return {
      grampanchayats: s.grampanchayats ?? 0,
      users,
      active,
      inactive,
      pending,
      verified: Math.max(0, users - pending),
      activePct: pct(active, users),
      verifiedPct: pct(users - pending, users),
      monthly,
      thisMonth,
      lastMonth,
      sixMonths: { users: monthly.reduce((a, m) => a + m.users, 0), gps: monthly.reduce((a, m) => a + m.gps, 0) },
      weekly: {
        users: s.weekly?.users || EMPTY_WEEK,
        grampanchayats: s.weekly?.grampanchayats || EMPTY_WEEK,
        logins: s.weekly?.logins || EMPTY_WEEK,
        masterEntries: s.weekly?.masterEntries || EMPTY_WEEK,
      },
      byRole: [...(s.usersByRole || [])].sort((a, b) => b.count - a.count).map((r) => ({ id: r.roleId, name: r.roleNameMr || r.roleName, en: r.roleName, count: r.count })),
      districts: s.topDistricts || [],
      activity: s.recentActivity || [],
      loginDays,
      loginTotal,
      busiestDay: loginTotal ? loginDays.reduce((m, d) => (d.logins > m.logins ? d : m), loginDays[0]) : null,
      geo: { divisions: s.divisions ?? 0, districts: s.districts ?? 0, blocks: s.blocks ?? 0 },
    };
  }, [data]);

  return { data, d: derived, loading: !data && !error, error, refreshing, loadedAt, reload: load };
}
