import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, FileBadge, Plus, Printer, Search, XCircle } from 'lucide-react';
import { gpPath, useGp } from '../../../context/GpContext';
import { useAuth } from '../../../context/AuthContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import CertificateFormDrawer from '../../../components/egram/CertificateFormDrawer';
import { Badge, Button, Card, Drawer, EmptyState, Input, Pagination, Skeleton, Tabs, Textarea } from '../../../components/ui';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { dmy, esc, printDocument, rs } from '../../../utils/egramPrint';

const LIMIT = 20;
const STATES = [
  { key: 'all', label: 'सर्व' },
  { key: 'pending', label: 'प्रलंबित' },
  { key: 'approved', label: 'प्रमाणित' },
  { key: 'rejected', label: 'नाकारले' },
];
const TONE = { pending: 'warning', approved: 'success', rejected: 'danger' };

/** Type-specific fields the app stores in `details` (same Marathi labels as the mobile form). */
const DETAIL_LABELS = {
  childName: 'बाळाचे नाव',
  dateOfBirth: 'जन्म दिनांक',
  placeOfBirth: 'जन्म ठिकाण',
  gender: 'लिंग',
  motherName: 'आईचे नाव',
  deceasedName: 'मृत व्यक्तीचे नाव',
  dateOfDeath: 'मृत्यू दिनांक',
  placeOfDeath: 'मृत्यू ठिकाण',
  age: 'वय',
  husbandName: 'पतीचे नाव',
  wifeName: 'पत्नीचे नाव',
  marriageDate: 'विवाह दिनांक',
  venue: 'विवाह ठिकाण',
  purpose: 'प्रमाणपत्राचा उद्देश',
  familyNo: 'दारिद्र्यरेषा कुटुंब क्रमांक',
  bplYear: 'यादीचे वर्ष',
  address: 'पत्ता',
};
const isDateKey = (k) => /date/i.test(k);
const detailRows = (c) =>
  Object.entries(c.details || {})
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => [DETAIL_LABELS[k] || k, isDateKey(k) ? dmy(v) : String(v)]);

const when = (iso) => (iso ? dmy(String(iso).slice(0, 10)) : '—');

/** Rows shown in the panel and on the printed certificate. */
const infoRows = (c) => [
  ['अर्जदाराचे नाव', [c.applicantNameMr, c.applicantNameEn].filter(Boolean).join(' / ')],
  ['वडिलांचे / पतीचे नाव', c.fatherName],
  ['मोबाइल', c.mobile],
  ['ई-मेल', c.email],
  ['आधार', c.aadhaarLast4 ? `XXXX XXXX ${c.aadhaarLast4}` : null],
  ['मालमत्ता क्र.', c.propertyNo],
  ['आर्थिक वर्ष', c.financialYear],
  ['नोंदणी क्र.', c.registrationNo ? `${c.registrationNo}${c.registrationYear ? ` / ${c.registrationYear}` : ''}` : null],
  ...detailRows(c),
].filter(([, v]) => v !== null && v !== undefined && v !== '');

function certificateHtml(c, gp) {
  const rows = infoRows(c)
    .filter(([k]) => !['मोबाइल', 'ई-मेल', 'आधार'].includes(k))
    .map(([k, v]) => `<tr><th style="text-align:left;width:40%">${esc(k)}</th><td>${esc(v)}</td></tr>`)
    .join('');
  return `<div class="doc"><h1>${esc(c.typeLabel)}</h1><h2>${esc(gpPath(gp))}</h2>
<p class="sub">दाखला क्रमांक: <b>${esc(c.certificateNo || '')}</b> · दिनांक: ${esc(when(c.decidedAt))}</p>
<table><tbody>${rows}</tbody></table>
<p class="note">हा दाखला ग्रामपंचायतीच्या अभिलेखानुसार देण्यात येत आहे.${c.remark ? ` शेरा: ${esc(c.remark)}` : ''}</p>
<div class="sign"><span>सरपंच</span><span>ग्रामसेवक / ग्रामविकास अधिकारी</span></div></div>`;
}

function Row({ k, v }) {
  return (
    <div className="grid grid-cols-3 gap-3 py-2 text-sm">
      <dt className="text-slate-500">{k}</dt>
      <dd className="col-span-2 whitespace-pre-line text-slate-900">{v}</dd>
    </div>
  );
}

/** One application: details, then approve (optional remark) or reject (reason required). Approved ones can be printed. */
function Detail({ api, id, onClose, onChanged }) {
  const { gp } = useGp();
  const { can } = useAuth();
  const [c, setC] = useState(null);
  const [remark, setRemark] = useState('');
  const [busy, setBusy] = useState(null);

  useEffect(() => {
    setC(null);
    setRemark('');
    if (id) api.get(id).then(setC).catch((e) => { showApiError(e); onClose(); });
  }, [api, id, onClose]);

  const decide = async (kind) => {
    setBusy(kind);
    try {
      const r = kind === 'approve' ? await api.approve(c.id, remark.trim()) : await api.reject(c.id, remark.trim());
      setC(r);
      notifySuccess(kind === 'approve' ? 'दाखला प्रमाणित केला' : 'अर्ज नाकारला');
      onChanged();
    } catch (e) {
      showApiError(e);
    } finally {
      setBusy(null);
    }
  };
  const print = () => {
    try {
      printDocument(c.typeLabel, certificateHtml(c, gp));
    } catch (e) {
      showApiError(e);
    }
  };

  const canDecide = c && c.status === 'pending' && can('mobile-certificates', 'edit');
  return (
    <Drawer
      open={Boolean(id)}
      onClose={onClose}
      title={c ? `${c.typeLabel} — अर्ज क्र. ${c.id}` : 'दाखला अर्ज'}
      description={c ? `${when(c.createdAt)} · ${c.byCitizen ? 'नागरिकाने मोबाईल ॲपमधून अर्ज केला' : 'कार्यालयाने नोंदवला'}` : undefined}
      footer={
        canDecide ? (
          <>
            <Button variant="danger" icon={XCircle} loading={busy === 'reject'} disabled={Boolean(busy) || remark.trim().length < 3} onClick={() => decide('reject')}>
              नाकारा
            </Button>
            <Button variant="success" icon={CheckCircle2} loading={busy === 'approve'} disabled={Boolean(busy)} onClick={() => decide('approve')}>
              मंजूर करा
            </Button>
          </>
        ) : c?.status === 'approved' ? (
          <Button variant="secondary" icon={Printer} onClick={print}>
            दाखला प्रिंट करा
          </Button>
        ) : undefined
      }
    >
      {!c ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={TONE[c.status]} dot>{c.statusLabel}</Badge>
            {c.certificateNo && <Badge tone="brand">दाखला क्र. {c.certificateNo}</Badge>}
            <Badge>शुल्क {rs(c.fee)}</Badge>
          </div>
          <dl className="divide-y divide-slate-100">
            {infoRows(c).map(([k, v]) => <Row key={k} k={k} v={v} />)}
          </dl>

          {c.status !== 'pending' ? (
            <div className={`rounded-xl border p-4 ${c.status === 'approved' ? 'border-emerald-200 bg-emerald-50/60' : 'border-rose-200 bg-rose-50/60'}`}>
              <dl className="divide-y divide-white/60">
                <Row k={c.status === 'approved' ? 'प्रमाणित करणारे' : 'नाकारणारे'} v={c.decidedBy || '—'} />
                <Row k="दिनांक" v={when(c.decidedAt)} />
                {c.remark && <Row k={c.status === 'approved' ? 'शेरा' : 'कारण'} v={c.remark} />}
              </dl>
            </div>
          ) : canDecide ? (
            <label className="block rounded-xl border border-slate-200 p-4 text-sm">
              <span className="mb-1 block font-medium text-slate-700">शेरा / नाकारण्याचे कारण</span>
              <Textarea rows={3} value={remark} onChange={(e) => setRemark(e.target.value)} maxLength={500} placeholder="मंजूर करताना ऐच्छिक; नाकारताना कारण आवश्यक" />
              <span className="mt-1 block text-xs text-slate-500">मंजूर केल्यावर दाखला क्रमांक आपोआप दिला जातो आणि नागरिकाला ॲपमध्ये दिसतो.</span>
            </label>
          ) : (
            <p className="text-sm text-slate-500">हा अर्ज प्रलंबित आहे.</p>
          )}
        </div>
      )}
    </Drawer>
  );
}

/** दाखले अर्ज — certificate applications from the mobile app, for the GP admin panel. */
function Screen() {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.certificates(gp.id), [gp.id]);
  const [state, setState] = useState('all');
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [res, setRes] = useState(null);
  const [counts, setCounts] = useState({});
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(false);
  const { can } = useAuth();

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
      <PageHeader title="दाखले अर्ज" subtitle="नागरिक सेवा (मोबाईल ॲप)" description="जन्म, मृत्यू, विवाह, थकबाकी नसल्याचे व मालमत्ता दाखल्यांचे अर्ज — तपासा, मंजूर करा किंवा नाकारा" actions={can('mobile-certificates', 'create') && <Button icon={Plus} onClick={() => setAdding(true)}>नवीन दाखला अर्ज</Button>} />

      <div className="mb-5 grid gap-3 sm:grid-cols-4">
        {[['एकूण अर्ज', counts.all], ['प्रलंबित', counts.pending], ['प्रमाणित', counts.approved], ['नाकारले', counts.rejected]].map(([l, v]) => (
          <Card key={l} className="p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{l}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{v ?? '—'}</p>
          </Card>
        ))}
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <Tabs tabs={STATES.map((s) => ({ ...s, count: counts[s.key] }))} value={state} onChange={(k) => { setState(k); setPage(1); }} />
          <Input icon={Search} value={text} onChange={(e) => setText(e.target.value)} placeholder="नाव / मोबाइल / मालमत्ता / दाखला क्र." className="sm:w-72" aria-label="अर्ज शोधा" />
        </div>
        {!res ? (
          <div className="p-4"><Skeleton className="h-48 w-full" /></div>
        ) : res.data.length === 0 ? (
          <EmptyState icon={FileBadge} title={state === 'pending' ? 'प्रलंबित अर्ज नाही' : 'दाखला अर्ज नाहीत'} description="नागरिकांनी मोबाईल ॲपमधून दाखल्यासाठी अर्ज केल्यावर तो येथे दिसेल." className="py-12" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-sm">
              <caption className="sr-only">दाखला अर्जांची यादी</caption>
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  {['क्र.', 'दाखला प्रकार', 'अर्जदार', 'मालमत्ता क्र.', 'अर्ज दिनांक', 'शुल्क', 'स्रोत', 'स्थिती', 'दाखला क्र.', ''].map((h, i) => (
                    <th key={i} scope="col" className="px-4 py-3 font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {res.data.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 tabular-nums text-slate-500">{c.id}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{c.typeLabel}</td>
                    <td className="px-4 py-3">
                      <p className="text-slate-900">{c.applicantNameMr || c.applicantNameEn}</p>
                      <p className="text-xs text-slate-500">{c.mobile}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{c.propertyNo || '—'}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">{when(c.createdAt)}</td>
                    <td className="px-4 py-3 tabular-nums text-slate-600">{rs(c.fee)}</td>
                    <td className="px-4 py-3"><Badge tone={c.byCitizen ? 'brand' : 'neutral'}>{c.byCitizen ? 'नागरिक ॲप' : 'कार्यालय'}</Badge></td>
                    <td className="px-4 py-3"><Badge tone={TONE[c.status]} dot>{c.statusLabel}</Badge></td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">{c.certificateNo || '—'}</td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant={c.status === 'pending' ? 'primary' : 'secondary'} onClick={() => setOpen(c.id)}>
                        {c.status === 'pending' ? 'तपासा / मंजूर' : 'पहा'}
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

      {adding && <CertificateFormDrawer gpId={gp.id} api={api} onClose={() => setAdding(false)} onSaved={(c) => { setAdding(false); load(); loadCounts(); setOpen(c.id); }} />}
      <Detail api={api} id={open} onClose={closeDetail} onChanged={() => { load(); loadCounts(); }} />
    </>
  );
}

export default function CertificatesPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
