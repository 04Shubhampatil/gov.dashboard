import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ExternalLink, ImagePlus, MapPin, MessageSquareWarning, Search, X } from 'lucide-react';
import { useGp } from '../../../context/GpContext';
import { useAuth } from '../../../context/AuthContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Badge, Button, Card, Drawer, EmptyState, Input, Pagination, Skeleton, Tabs, Textarea } from '../../../components/ui';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { dmy } from '../../../utils/egramPrint';

const LIMIT = 20;
const STATES = [
  { key: 'all', label: 'सर्व' },
  { key: 'pending', label: 'प्रलंबित' },
  { key: 'resolved', label: 'निराकरण' },
];

const time = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false });
};
const when = (iso) => (iso ? `${dmy(String(iso).slice(0, 10))} ${time(iso)}` : '—');

function StatusPill({ g }) {
  return (
    <Badge tone={g.status === 'resolved' ? 'success' : 'warning'} dot>
      {g.statusLabel}
    </Badge>
  );
}

function Photos({ list, title }) {
  if (!list?.length) return null;
  return (
    <div>
      <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">{title}</p>
      <div className="grid grid-cols-3 gap-2">
        {list.map((p) => (
          <a key={p.id} href={p.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
            <img src={p.url} alt={p.label || title} className="aspect-square w-full object-cover" loading="lazy" />
          </a>
        ))}
      </div>
    </div>
  );
}

function Row({ k, v }) {
  if (v === null || v === undefined || v === '') return null;
  return (
    <div className="grid grid-cols-3 gap-3 py-2 text-sm">
      <dt className="text-slate-500">{k}</dt>
      <dd className="col-span-2 whitespace-pre-line text-slate-900">{v}</dd>
    </div>
  );
}

/** One complaint: details, photos, location, and the resolve form (remark + photos). */
function Detail({ api, id, onClose, onChanged }) {
  const { can } = useAuth();
  const [g, setG] = useState(null);
  const [remark, setRemark] = useState('');
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setG(null);
    setRemark('');
    setFiles([]);
    if (id) api.get(id).then(setG).catch((e) => { showApiError(e); onClose(); });
  }, [api, id, onClose]);

  const resolve = async () => {
    setBusy(true);
    try {
      const r = await api.resolve(g.id, remark.trim(), files);
      setG(r);
      notifySuccess('तक्रार निराकरण झाली');
      onChanged();
    } catch (e) {
      showApiError(e);
    } finally {
      setBusy(false);
    }
  };

  const canResolve = g && g.status !== 'resolved' && can('mobile-grievances', 'edit');
  return (
    <Drawer
      open={Boolean(id)}
      onClose={onClose}
      title={g ? `तक्रार क्र. ${g.id} — ${g.categoryLabel}` : 'तक्रार'}
      description={g ? `${when(g.createdAt)} · ${g.byCitizen ? 'नागरिकाने मोबाईल ॲपमधून नोंदवली' : 'कार्यालयाने नोंदवली'}` : undefined}
      footer={
        canResolve ? (
          <>
            <Button variant="secondary" onClick={onClose}>बंद करा</Button>
            <Button variant="success" icon={CheckCircle2} loading={busy} disabled={remark.trim().length < 3} onClick={resolve}>
              निराकरण झाले
            </Button>
          </>
        ) : undefined
      }
    >
      {!g ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="space-y-6">
          <div className="flex items-center gap-2">
            <StatusPill g={g} />
          </div>
          <dl className="divide-y divide-slate-100">
            <Row k="तक्रारदार" v={[g.nameMr, g.nameEn].filter(Boolean).join(' / ')} />
            <Row k="मोबाइल" v={g.mobile} />
            <Row k="ई-मेल" v={g.email} />
            <Row k="पत्ता" v={g.address} />
            <Row k="प्रकार" v={g.categoryLabel} />
            <Row k="तक्रारीचा तपशील" v={g.description} />
          </dl>
          {g.latitude !== null && g.longitude !== null && (
            <a href={`https://www.google.com/maps?q=${g.latitude},${g.longitude}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline">
              <MapPin className="size-4" aria-hidden="true" /> नकाशावर ठिकाण पहा ({g.latitude.toFixed(5)}, {g.longitude.toFixed(5)})
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          )}
          <Photos list={g.photos} title="तक्रारीचे फोटो" />

          {g.status === 'resolved' ? (
            <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
              <p className="flex items-center gap-2 text-sm font-semibold text-emerald-800">
                <CheckCircle2 className="size-4" aria-hidden="true" /> निराकरण झाले
              </p>
              <dl className="divide-y divide-emerald-100">
                <Row k="निराकरणाचा तपशील" v={g.resolutionRemark} />
                <Row k="निराकरण करणारे" v={g.resolvedBy} />
                <Row k="दिनांक" v={when(g.resolvedAt)} />
              </dl>
              <Photos list={g.resolutionPhotos} title="निराकरणाचे फोटो" />
            </div>
          ) : canResolve ? (
            <div className="space-y-3 rounded-xl border border-slate-200 p-4">
              <p className="text-sm font-semibold text-slate-800">तक्रार निराकरण</p>
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">
                  निराकरणाचा तपशील <span className="text-rose-600">*</span>
                </span>
                <Textarea rows={3} value={remark} onChange={(e) => setRemark(e.target.value)} placeholder="उदा. रस्त्यावरील खड्डा बुजवला" maxLength={1000} />
              </label>
              <div>
                <span className="mb-1 block text-sm font-medium text-slate-700">फोटो (ऐच्छिक, ४ पर्यंत)</span>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50">
                  <ImagePlus className="size-4" aria-hidden="true" /> फोटो निवडा
                  <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => setFiles((f) => [...f, ...Array.from(e.target.files || [])].slice(0, 4))} />
                </label>
                {files.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {files.map((f, i) => (
                      <li key={`${f.name}-${i}`} className="flex items-center justify-between rounded-md bg-slate-50 px-2 py-1 text-xs text-slate-600">
                        <span className="truncate">{f.name}</span>
                        <button type="button" aria-label={`${f.name} काढा`} onClick={() => setFiles((x) => x.filter((_, j) => j !== i))} className="ml-2 text-slate-400 hover:text-rose-600">
                          <X className="size-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500">ही तक्रार अजून प्रलंबित आहे.</p>
          )}
        </div>
      )}
    </Drawer>
  );
}

/** तक्रारी — complaints raised in the mobile app, for the GP admin panel. */
function Screen() {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.grievances(gp.id), [gp.id]);
  const [state, setState] = useState('all');
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [res, setRes] = useState(null);
  const [counts, setCounts] = useState({});
  const [open, setOpen] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => { setSearch(text.trim()); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [text]);

  const load = useCallback(() => {
    setRes(null);
    api.list({ page, limit: LIMIT, state, search: search || undefined })
      .then(setRes)
      .catch((e) => { showApiError(e); setRes({ data: [], meta: {} }); });
  }, [api, page, state, search]);
  useEffect(load, [load]);

  // tab counts
  const loadCounts = useCallback(() => {
    Promise.all(STATES.map((s) => api.list({ page: 1, limit: 1, state: s.key }).then((r) => [s.key, r.meta.filtered ?? r.meta.total ?? 0])))
      .then((l) => setCounts(Object.fromEntries(l)))
      .catch(() => {});
  }, [api]);
  useEffect(loadCounts, [loadCounts]);

  const total = res ? (res.meta.filtered ?? res.meta.total ?? res.data.length) : 0;
  const pages = Math.max(1, Math.ceil(total / LIMIT));
  const closeDetail = useCallback(() => setOpen(null), []);

  return (
    <>
      <PageHeader title="तक्रारी" subtitle="नागरिक सेवा (मोबाईल ॲप)" description="नागरिकांनी मोबाईल ॲपमधून नोंदवलेल्या तक्रारी — तपशील, फोटो आणि निराकरण" />

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        {[['एकूण तक्रारी', counts.all], ['प्रलंबित', counts.pending], ['निराकरण झालेल्या', counts.resolved]].map(([l, v]) => (
          <Card key={l} className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{l}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{v ?? '—'}</p>
          </Card>
        ))}
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <Tabs tabs={STATES.map((s) => ({ ...s, count: counts[s.key] }))} value={state} onChange={(k) => { setState(k); setPage(1); }} />
          <Input icon={Search} value={text} onChange={(e) => setText(e.target.value)} placeholder="नाव / मोबाइल / तपशील शोधा" className="sm:w-72" aria-label="तक्रार शोधा" />
        </div>
        {!res ? (
          <div className="p-4"><Skeleton className="h-48 w-full" /></div>
        ) : res.data.length === 0 ? (
          <EmptyState icon={MessageSquareWarning} title={state === 'pending' ? 'प्रलंबित तक्रार नाही' : 'तक्रारी नाहीत'} description="नागरिकांनी मोबाईल ॲपमधून तक्रार नोंदवल्यावर ती येथे दिसेल." className="py-12" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-sm">
              <caption className="sr-only">तक्रारींची यादी</caption>
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  {['क्र.', 'तक्रारदार', 'प्रकार', 'तपशील', 'पत्ता', 'दिनांक', 'फोटो', 'स्थिती', ''].map((h, i) => (
                    <th key={i} scope="col" className="px-4 py-3 font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {res.data.map((g) => (
                  <tr key={g.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 tabular-nums text-slate-500">{g.id}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{g.nameMr || g.nameEn}</p>
                      <p className="text-xs text-slate-500">{g.mobile}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{g.categoryLabel}</td>
                    <td className="max-w-xs px-4 py-3 text-slate-700"><p className="line-clamp-2">{g.description}</p></td>
                    <td className="max-w-[12rem] px-4 py-3 text-slate-500"><p className="truncate">{g.address || '—'}</p></td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">{when(g.createdAt)}</td>
                    <td className="px-4 py-3 tabular-nums text-slate-600">{g.photos.length + g.resolutionPhotos.length || '—'}</td>
                    <td className="px-4 py-3"><StatusPill g={g} /></td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant={g.status === 'pending' ? 'primary' : 'secondary'} onClick={() => setOpen(g.id)}>
                        {g.status === 'pending' ? 'पहा / निराकरण' : 'पहा'}
                      </Button>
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

      <Detail api={api} id={open} onClose={closeDetail} onChanged={() => { load(); loadCounts(); }} />
    </>
  );
}

export default function GrievancesPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
