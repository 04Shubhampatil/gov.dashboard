import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileWarning, Printer, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import ReportTable from '../../../components/egram/ReportTable';
import useSources from '../../../components/egram/useSources';
import { Badge, Button, Card, Checkbox, EmptyState, FormField, IconButton, Input, Select, Skeleton, Tabs, useConfirm } from '../../../components/ui';
import useForm from '../../../utils/useForm';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { dmy, esc, gpHead, printDocument, rs, useFinancialYears } from '../../../utils/egramPrint';

const today = () => new Date().toLocaleDateString('en-CA');
/** Days the notice gives to pay; the server refuses a warrant dated within them. */
const dueFrom = (date) => new Date(Date.parse(`${date}T00:00:00Z`) + 31 * 864e5).toISOString().slice(0, 10);
const KINDS = {
  notice: { module: 'legacy-61', title: 'कर मागणी बिल नोटीस', section: '१२९ (२)', noun: 'नोटीस', make: 'नोटीस तयार करा', description: 'कर न भरलेल्या मालमत्तांसाठी मागणी लेख (नमुना ब); आधी कर मागणी बिल दिलेले असावे' },
  japti: { module: 'legacy-62', title: 'जप्तीचे अधिपत्र', section: '१२९ (३)', noun: 'जप्ती अधिपत्र', make: 'अधिपत्र तयार करा', description: 'नोटीस देऊनही कर न भरलेल्या मालमत्तांसाठी; फक्त १२९ (२) नोटीस दिलेल्या मालमत्ता दिसतात, आणि नोटीसचे ३० दिवस झाल्यावरच अधिपत्र काढता येते' },
};

/** One notice / warrant per property. The wording follows the old panel's मागणी लेख. */
function noticeHtml(d) {
  const { gp } = d;
  const place = esc(gp.nameMr || gp.nameEn);
  const [y1, y2] = d.financialYear.split('-');
  const span = `०१/०४/${y1} ते ३१/०३/${y2.length === 2 ? y1.slice(0, 2) + y2 : y2}`;
  return d.rows.map((r, i) => {
    const rows = [...r.heads.filter((h) => h.pending).map((h) => [h.label, h.pending]), r.penalty && ['दंड', r.penalty], r.noticeFee && ['नोटीस / वसुली फी', r.noticeFee], r.discount && ['सूट (−)', -r.discount]].filter(Boolean);
    const table = `<table><thead><tr><th>तपशील</th><th class="n">रक्कम</th></tr></thead><tbody>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${rs(v)}</td></tr>`).join('')}<tr class="tot"><td>एकूण देय</td><td class="n">${rs(r.amount)}</td></tr></tbody></table>`;
    const text = d.kind === 'notice'
      ? `<p style="line-height:1.9">श्री / श्रीमती <b>${esc(r.owner)}</b>${r.occupant && r.occupant !== r.owner ? ` (भोगवटादार ${esc(r.occupant)})` : ''} यांच्याकडून ${esc(span)} या मुदतीसाठी येणे असलेली <b>${rs(r.amount)}</b> रकमेची मागणी करीत आहे. या मागणी लेखाची बजावणी केल्याच्या तारखेपासून <b>तीस दिवसांच्या आत</b> उक्त रक्कम ${place} येथील ग्रामपंचायत कार्यालयात भरावी. रक्कम न भरल्यास किंवा न भरण्याबद्दल पंचायतीची खात्री होईल असे पुरेसे कारण न दाखविल्यास ती रक्कम खर्चासह वसूल करण्यासाठी जप्तीचे अधिपत्र बजावण्यात येईल.</p>`
      : `<p style="line-height:1.9">श्री / श्रीमती <b>${esc(r.owner)}</b> यांच्याकडे ${esc(span)} या मुदतीचा कर येणे आहे. त्यांना दिनांक <b>${dmy(r.firstNotice)}</b> रोजी कलम १२९ (२) अन्वये मागणी लेख देऊनही त्यांनी रक्कम भरलेली नाही किंवा पुरेसे कारण दाखविलेले नाही. त्यामुळे खालील एकूण <b>${rs(r.amount)}</b> रक्कम त्यांच्या जंगम मालमत्तेची अटकावणी करून वसूल करण्यासाठी हे अधिपत्र देण्यात येत आहे. रक्कम भरल्यास अटकावणी करू नये.</p>`;
    return `<div class="doc">${gpHead(gp, d.kind === 'notice' ? 'मागणी लेख (नोटीस)' : 'जप्तीचे अधिपत्र', `महाराष्ट्र ग्रामपंचायत अधिनियम — कलम ${KINDS[d.kind].section}`)}
      <div class="meta"><span>क्र.: <b>${d.id}/${i + 1}</b></span><span>दिनांक: <b>${dmy(d.noticeDate)}</b></span><span>ठराव क्र.: <b>${esc(d.resolutionNo)}</b></span></div>
      <div class="meta"><span>मालमत्ता क्र.: <b>${esc(r.propertyNo)}</b></span><span>वॉर्ड: <b>${esc(r.ward)}</b></span><span>रस्ता: <b>${esc(r.road)}</b></span></div>
      ${text}${table}
      <div class="sign"><span class="stamp">ग्रामपंचायत शिक्का</span><span>सरपंच</span><span>ग्रामसेवक / ग्रामविकास अधिकारी</span></div></div>`;
  }).join('');
}

function Create({ gp, api, cfg, kind, onDone }) {
  const years = useFinancialYears();
  const src = useSources(gp.id, ['wards']);
  const [rows, setRows] = useState(null);
  const [picked, setPicked] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const form = useForm({ financialYearId: '', wardId: '', noticeDate: today(), resolutionNo: '', fee: '' }, { financialYearId: { required: true }, noticeDate: { required: true }, resolutionNo: { required: true } });
  const v = form.values;
  useEffect(() => {
    const cur = years.find((y) => y.isCurrent) || years[0];
    if (cur && !v.financialYearId) form.setField('financialYearId', String(cur.value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [years]);
  const ready = (r) => kind !== 'japti' || v.noticeDate >= dueFrom(r.noticeDate);
  const load = async () => {
    setBusy(true);
    try {
      const l = await api.eligible({ financialYearId: v.financialYearId, wardId: v.wardId || undefined });
      setRows(l);
      setPicked(new Set(l.filter((r) => !r.already && ready(r)).map((r) => r.id)));
    } catch (e) {
      showApiError(e);
    } finally {
      setBusy(false);
    }
  };
  const scope = (k) => (x) => { form.setField(k, x ? String(x) : ''); setRows(null); };
  const toggle = (id) => setPicked((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const save = async () => {
    if (!form.validate()) return;
    if (await form.submit(() => api.create({ ...v, fee: v.fee || 0, demandIds: [...picked] }))) {
      notifySuccess(`${picked.size} ${cfg.noun} तयार`);
      onDone();
    }
  };
  return (
    <>
      <Card className="mb-5 p-5">
        <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <FormField id="nt-fy" label="आर्थिक वर्ष" required><Select id="nt-fy" options={years} value={v.financialYearId} isClearable={false} onChange={scope('financialYearId')} /></FormField>
          <FormField id="nt-ward" label="वॉर्ड"><Select id="nt-ward" options={src.wards || []} value={v.wardId} placeholder="सर्व वॉर्ड" onChange={scope('wardId')} /></FormField>
          <Button icon={Search} loading={busy} disabled={!v.financialYearId} onClick={load}>थकबाकीदार दाखवा</Button>
        </div>
      </Card>
      {rows && (rows.length === 0 ? (
        <EmptyState icon={FileWarning} title="पात्र मालमत्ता नाही" description={kind === 'japti' ? 'या वर्षात १२९ (२) नोटीस दिलेली व अजून बाकी असलेली मालमत्ता नाही.' : 'या निवडीत कराची बाकी असलेली मागणी नाही.'} />
      ) : (
        <>
          <Card className="mb-4 p-5">
            <form noValidate className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
              <FormField id="nt-date" label="हुकुम दिनांक" required error={form.errors.noticeDate}><Input id="nt-date" type="date" value={v.noticeDate} error={form.errors.noticeDate} onChange={(e) => form.setField('noticeDate', e.target.value)} /></FormField>
              <FormField id="nt-res" label="ठराव क्रमांक" required error={form.errors.resolutionNo}><Input id="nt-res" maxLength={60} value={v.resolutionNo} error={form.errors.resolutionNo} onChange={(e) => form.setField('resolutionNo', e.target.value)} /></FormField>
              <FormField id="nt-fee" label="नोटीस फी (प्रत्येकी ₹)" error={form.errors.fee} hint="प्रत्येक मागणीत जोडली जाईल"><Input id="nt-fee" inputMode="decimal" value={v.fee} error={form.errors.fee} onChange={(e) => form.setField('fee', e.target.value.replace(/[^0-9.]/g, ''))} /></FormField>
              <Button type="submit" className="sm:mt-6" loading={form.saving} disabled={!picked.size}>{picked.size} {cfg.make}</Button>
            </form>
            {form.errors.demandIds && <p className="mt-3 text-sm text-rose-700" role="alert">{form.errors.demandIds}</p>}
          </Card>
          <ReportTable
            caption="थकबाकीदार"
            rowKey={(i) => rows[i].id}
            heads={[<Checkbox key="all" checked={picked.size === rows.length} indeterminate={picked.size > 0} label="सर्व निवडा" onChange={(on) => setPicked(new Set(on ? rows.map((r) => r.id) : []))} />, 'मालमत्ता क्र.', 'वॉर्ड', 'मालमत्ता धारक', { label: 'एकूण मागणी', n: true }, { label: 'वसूल', n: true }, { label: 'बाकी', n: true }, ...(kind === 'japti' ? ['नोटीस दिनांक'] : []), 'याआधी']}
            rows={rows.map((r) => [<Checkbox key="c" checked={picked.has(r.id)} label={`मालमत्ता ${r.propertyNo} निवडा`} onChange={() => toggle(r.id)} />, <b key="n">{r.propertyNo}</b>, r.ward, r.owner, rs(r.total), rs(r.collected), rs(r.pending), ...(kind === 'japti' ? [<span key="d">{dmy(r.noticeDate)}{!ready(r) && <span className="block text-xs text-amber-700">३० दिवस पूर्ण नाहीत</span>}</span>] : []), r.already ? <Badge key="a" tone="warning">{dmy(r.already)}</Badge> : '—'])}
          />
        </>
      ))}
    </>
  );
}

function Screen({ kind }) {
  const cfg = KINDS[kind];
  const { gp } = useGp();
  const { can } = useAuth();
  const confirm = useConfirm();
  const api = useMemo(() => egramApi.notices(gp.id, kind), [gp.id, kind]);
  const canCreate = can(cfg.module, 'create');
  const [tab, setTab] = useState('list');
  const [list, setList] = useState(null);
  const load = useCallback(() => { api.list().then(setList).catch((e) => { showApiError(e); setList([]); }); }, [api]);
  useEffect(load, [load]);
  const print = async (n) => {
    try {
      printDocument(cfg.title, noticeHtml(await api.get(n.id)));
    } catch (e) {
      showApiError(e);
    }
  };
  const remove = async (n) => {
    if (!(await confirm({ title: `${cfg.noun} हटवायची?`, description: `${n.count} मालमत्तांच्या मागणीतून नोटीस फीही कमी होईल.`, confirmLabel: 'हटवा', tone: 'danger' }))) return;
    try {
      await api.remove(n.id);
      notifySuccess('हटवले');
      load();
    } catch (e) {
      showApiError(e);
    }
  };
  return (
    <>
      <PageHeader title={cfg.title} subtitle={`नमुना क्रमांक ९ — कलम ${cfg.section}`} description={cfg.description} />
      {canCreate && <Tabs className="mb-4" value={tab} onChange={setTab} tabs={[{ key: 'list', label: 'यादी' }, { key: 'new', label: cfg.make }]} />}
      {tab === 'new' ? (
        <Create gp={gp} api={api} cfg={cfg} kind={kind} onDone={() => { load(); setTab('list'); }} />
      ) : !list ? <Skeleton className="h-48 w-full" /> : list.length === 0 ? (
        <EmptyState icon={FileWarning} title={`अजून एकही ${cfg.noun} नाही`} action={canCreate && <Button onClick={() => setTab('new')}>{cfg.make}</Button>} />
      ) : (
        <ReportTable
          caption={cfg.title}
          rowKey={(i) => list[i].id}
          heads={['क्र.', 'दिनांक', 'आर्थिक वर्ष', 'वॉर्ड', 'ठराव क्र.', { label: 'मालमत्ता', n: true }, { label: 'फी (प्रत्येकी)', n: true }, { label: 'एकूण रक्कम', n: true }, '']}
          rows={list.map((n) => [n.id, dmy(n.noticeDate), n.financialYear, n.ward, n.resolutionNo, n.count, rs(n.fee), rs(n.amount), (
            <span key="a" className="flex justify-end gap-1">
              <Button size="sm" variant="secondary" icon={Printer} onClick={() => print(n)}>छापा</Button>
              {can(cfg.module, 'delete') && <IconButton icon={Trash2} label="हटवा" tone="danger" onClick={() => remove(n)} />}
            </span>
          )])}
        />
      )}
    </>
  );
}

/** `kind` = notice (कलम १२९/२) | japti (कलम १२९/३). */
export default function NoticesPage({ kind }) {
  return <RequireGp><Screen key={kind} kind={kind} /></RequireGp>;
}
