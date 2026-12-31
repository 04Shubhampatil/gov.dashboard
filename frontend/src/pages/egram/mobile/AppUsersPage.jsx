import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Search, Smartphone, UserCheck, UserX } from 'lucide-react';
import { useGp } from '../../../context/GpContext';
import { useAuth } from '../../../context/AuthContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Button, Card, EmptyState, Input, Pagination, Skeleton, StatusBadge, Tabs, useConfirm } from '../../../components/ui';
import { notifySuccess, showApiError } from '../../../utils/notify';

const LIMIT = 20;
const REFRESH_MS = 30000;
const STATES = [
  { key: 'all', label: 'सर्व' },
  { key: 'active', label: 'सक्रिय' },
  { key: 'inactive', label: 'निष्क्रिय' },
];
const EMPTY = {
  all: 'अजून कोणीही ॲपमध्ये लॉगिन केलेले नाही',
  active: 'सक्रिय वापरकर्ता नाही',
  inactive: 'निष्क्रिय वापरकर्ता नाही',
};

const when = (iso) => {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '—';
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
/** Name the citizen typed in the app, else every name registered on this mobile in नवीन नाव नोंदणी (a family may share one). */
const typedName = (u) => u.nameMr || u.nameEn || '';
const nameOf = (u) => typedName(u) || u.registeredNames.join(', ');

/** ॲप वापरकर्ते — citizens who sign in to the mobile app; the office can switch an account off and on. */
function Screen() {
  const { gp } = useGp();
  const { can } = useAuth();
  const confirm = useConfirm();
  const api = useMemo(() => egramApi.appUsers(gp.id), [gp.id]);
  const [state, setState] = useState('all');
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [res, setRes] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    const t = setTimeout(() => { setSearch(text.trim()); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [text]);

  useEffect(() => { setRes(null); }, [api, state, search, page]);

  // new sign-ups appear without a page reload: every 30 s and whenever the window comes back into view
  useEffect(() => {
    let live = true;
    const load = (quiet) =>
      api.list({ page, limit: LIMIT, state, search: search || undefined })
        .then((r) => live && setRes(r))
        .catch((e) => {
          if (!live || quiet) return;
          showApiError(e);
          setRes({ data: [], meta: {} });
        });
    load(false);
    const quietly = () => { if (!document.hidden) load(true); };
    const timer = setInterval(quietly, REFRESH_MS);
    window.addEventListener('focus', quietly);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener('focus', quietly);
    };
  }, [api, page, state, search, tick]);

  const counts = res?.meta.counts || {};
  const total = res?.meta.filtered ?? 0;
  const pages = Math.max(1, Math.ceil(total / LIMIT));
  const canToggle = can('mobile-users', 'toggle');

  // the last row of a page may leave the current tab after a change
  useEffect(() => { if (res && page > pages) setPage(pages); }, [res, page, pages]);

  const change = async (u, isActive) => {
    const who = [nameOf(u), u.mobile].filter(Boolean).join(' · ');
    const yes = await confirm({
      title: isActive ? 'वापरकर्ता सक्रिय करायचा?' : 'वापरकर्ता निष्क्रिय करायचा?',
      description: isActive ? `${who} — या मोबाइल नंबरवरून ॲपमध्ये लॉगिन करता येईल.` : `${who} — ॲपमध्ये लॉगिन करता येणार नाही. सध्या लॉगिन असल्यास तेही बंद होईल.`,
      confirmLabel: isActive ? 'सक्रिय करा' : 'निष्क्रिय करा',
      tone: isActive ? 'primary' : 'danger',
    });
    if (!yes) return;
    setBusyId(u.id);
    try {
      await api.setStatus(u.id, isActive);
      notifySuccess(isActive ? 'वापरकर्ता सक्रिय केला' : 'वापरकर्ता निष्क्रिय केला');
      reload();
    } catch (e) {
      showApiError(e);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <PageHeader
        title="ॲप वापरकर्ते"
        subtitle="नागरिक सेवा (मोबाईल ॲप)"
        description="मोबाईल ॲपमध्ये लॉगिन केलेले नागरिक. निष्क्रिय केलेल्या नागरिकाला ॲपमध्ये लॉगिन करता येत नाही."
        actions={<Button variant="secondary" icon={RefreshCw} onClick={reload}>ताजी माहिती</Button>}
      />

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:items-center lg:justify-between">
          <Tabs tabs={STATES.map((s) => ({ ...s, count: counts[s.key] }))} value={state} onChange={(k) => { setState(k); setPage(1); }} />
          <Input icon={Search} value={text} onChange={(e) => setText(e.target.value)} placeholder="नाव / मोबाइल शोधा" className="lg:w-72" aria-label="वापरकर्ता शोधा" />
        </div>
        {!res ? (
          <div className="p-4"><Skeleton className="h-48 w-full" /></div>
        ) : res.data.length === 0 ? (
          <EmptyState icon={Smartphone} title={search ? 'या शोधासाठी वापरकर्ता सापडला नाही' : EMPTY[state]} description="नागरिकाने ॲपमध्ये मोबाइल व OTP टाकल्यावर त्याचे नाव येथे दिसेल." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <caption className="sr-only">ॲप वापरकर्त्यांची यादी</caption>
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  {['क्र.', 'नाव', 'स्थिती', 'मोबाइल', 'मालमत्ता क्र.', 'नोंदणी / शेवटचे लॉगिन', 'कृती'].map((h) => (
                    <th key={h} scope="col" className={`px-4 py-3 font-medium ${h === 'कृती' ? 'sticky right-0 bg-slate-50 text-right' : ''}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {res.data.map((u, i) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 tabular-nums text-slate-500">{(page - 1) * LIMIT + i + 1}</td>
                    <td className="max-w-[16rem] px-4 py-3">
                      <p className={nameOf(u) ? 'font-medium text-slate-900' : 'text-slate-500'}>{nameOf(u) || 'नाव भरलेले नाही'}</p>
                      <p className="text-xs text-slate-500">
                        {!u.registeredNames.length ? 'हा मोबाइल नाव नोंदणीत नाही' : typedName(u) ? `नाव नोंदणीत: ${u.registeredNames.join(', ')}` : 'नाव नोंदणीवरून'}
                      </p>
                    </td>
                    <td className="px-4 py-3"><StatusBadge active={u.isActive} /></td>
                    <td className="px-4 py-3 tabular-nums text-slate-700">{u.mobile}</td>
                    <td className="px-4 py-3 tabular-nums text-slate-700">{u.properties.join(', ') || '—'}</td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-slate-600">
                      <p>{when(u.createdAt)}</p>
                      <p className="text-xs text-slate-500">लॉगिन: {when(u.lastLoginAt)}</p>
                    </td>
                    <td className="sticky right-0 bg-white px-4 py-3">
                      {canToggle && (
                        <div className="flex justify-end gap-2 whitespace-nowrap">
                          {u.isActive ? (
                            <Button size="sm" variant="secondary" icon={UserX} loading={busyId === u.id} onClick={() => change(u, false)}>निष्क्रिय करा</Button>
                          ) : (
                            <Button size="sm" variant="success" icon={UserCheck} loading={busyId === u.id} onClick={() => change(u, true)}>सक्रिय करा</Button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {res && total > LIMIT && (
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-500">
            <span>एकूण {total}</span>
            <Pagination page={page} pages={pages} onChange={setPage} />
          </div>
        )}
      </Card>
    </>
  );
}

export default function AppUsersPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
