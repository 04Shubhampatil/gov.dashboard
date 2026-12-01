import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Plus } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import { mastersApi } from '../../../api/masters';
import PageHeader from '../../../components/layout/PageHeader';
import DataTable from '../../../components/DataTable';
import RowActions from '../../../components/RowActions';
import RequireGp from '../../../components/egram/RequireGp';
import { Button, Drawer, FormField, Input, Select } from '../../../components/ui';
import cn from '../../../components/ui/cn';
import useForm from '../../../utils/useForm';
import useCrud from '../../../utils/useCrud';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { dmy, rs, useFinancialYears } from '../../../utils/egramPrint';
import { today, useFunds } from '../n5/shared';

const MODULE = 'legacy-44';
const FORM_ID = 'n2-form';
const KINDS = [
  { value: 'jama', label: 'जमा' },
  { value: 'kharch', label: 'खर्च' },
];
const EMPTY = { id: 0, financialYearId: '', fundId: '', kind: 'kharch', entryDate: '', fromUpId: '', toUpId: '', amount: '', resolutionNo: '', resolutionDate: '', remarks: '' };
const dec = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
const s = (v) => (v === null || v === undefined ? '' : String(v));
const amt = (v) => (v < 0 ? `−${rs(-v)}` : rs(v));

/** अंदाजपत्रकीय / खर्च / शिल्लक of a head, as on the legacy form (read-only, from the registers). */
function Position({ title, head, after, tone }) {
  return (
    <div className={cn('rounded-xl border p-4 text-sm', tone)}>
      <p className="mb-2 font-semibold text-slate-800">{title}</p>
      {!head ? (
        <p className="text-slate-500">खाते निवडा</p>
      ) : (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
          <dt className="text-slate-500">अंदाजपत्रकीय रक्कम</dt><dd className="text-right tabular-nums text-slate-900">{rs(head.revised)}</dd>
          <dt className="text-slate-500">खर्च / जमा रक्कम</dt><dd className="text-right tabular-nums text-slate-900">{rs(head.actual)}</dd>
          <dt className="text-slate-500">शिल्लक रक्कम</dt><dd className="text-right font-semibold tabular-nums text-slate-900">{amt(head.balance)}</dd>
          {after !== undefined && (<><dt className="text-slate-500">पुनर्विनियोजनानंतर शिल्लक</dt><dd className={cn('text-right font-semibold tabular-nums', after < 0 ? 'text-rose-700' : 'text-emerald-700')}>{amt(after)}</dd></>)}
        </dl>
      )}
    </div>
  );
}

/** पुनर्विनियोजन व नियतवाटप — नमुना २ re-appropriation register. */
function Screen() {
  const { can } = useAuth();
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n2(gp.id), [gp.id]);
  const years = useFinancialYears();
  const funds = useFunds();
  const [f, setF] = useState({ financialYearId: '', fundId: '', kind: '' });
  const [open, setOpen] = useState(false);
  const [heads, setHeads] = useState([]);
  const [allUps, setAllUps] = useState([]);
  const [editing, setEditing] = useState(null);
  const crud = useCrud(api, (r) => `${r.srNo}. ${r.fromName} → ${r.toName}`);
  const form = useForm(EMPTY, {
    financialYearId: { required: true }, fundId: { required: true }, entryDate: { required: true }, fromUpId: { required: true }, toUpId: { required: true },
    amount: { required: true, rule: 'decimal' }, resolutionDate: { required: true },
  });
  const v = form.values;

  // no year is pre-selected: the list opens on every year; a new entry starts in the current year
  const curFy = String((years.find((y) => y.isCurrent) || years[0])?.value || '');
  // budget position of the side's heads (the "from" list), and every head of the side (the "to" list)
  useEffect(() => {
    if (!open || !v.financialYearId || !v.fundId) { setHeads([]); return; }
    api.heads({ financialYearId: v.financialYearId, fundId: v.fundId, kind: v.kind }).then(setHeads).catch((e) => { setHeads([]); showApiError(e); });
  }, [open, api, v.financialYearId, v.fundId, v.kind]);
  useEffect(() => {
    if (!open || !v.fundId) { setAllUps([]); return; }
    mastersApi.options('up-lekhashirsh', { transactionType: v.kind, fundId: v.fundId }).then((l) => setAllUps(l)).catch(() => setAllUps([]));
  }, [open, v.kind, v.fundId]);

  // while editing, show balances as they were before this entry
  const adjusted = (upId) => {
    const h = heads.find((x) => x.upId === Number(upId));
    if (!h || !editing || editing.kind !== v.kind || String(editing.fundId) !== v.fundId || String(editing.financialYearId) !== v.financialYearId) return h;
    const d = (editing.fromUpId === h.upId ? editing.amount : 0) - (editing.toUpId === h.upId ? editing.amount : 0);
    return { ...h, revised: h.revised + d, balance: h.balance + d };
  };
  const fromHead = v.fromUpId ? adjusted(v.fromUpId) : null;
  const toHeadRaw = v.toUpId ? adjusted(v.toUpId) : null;
  const toName = allUps.find((u) => String(u.id) === v.toUpId)?.name;
  const toHead = v.toUpId ? toHeadRaw || { revised: 0, actual: 0, balance: 0, name: toName } : null;
  const amount = Number(v.amount) || 0;
  const fromOptions = heads.filter((h) => h.balance > 0 || String(h.upId) === v.fromUpId).map((h) => ({ value: h.upId, label: `${h.name}${h.headNo ? ` (${h.headNo})` : ''} — शिल्लक ${rs(adjusted(h.upId).balance)}` }));
  const toOptions = allUps.filter((u) => String(u.id) !== v.fromUpId).map((u) => ({ value: u.id, label: u.accountHeadNo ? `${u.name} (${u.accountHeadNo})` : u.name }));

  const openAdd = () => {
    setEditing(null);
    form.reset({ ...EMPTY, financialYearId: f.financialYearId || curFy, fundId: f.fundId || (funds.length === 1 ? String(funds[0].value) : ''), kind: f.kind || 'kharch', entryDate: today(), resolutionDate: today() });
    setOpen(true);
  };
  const openEdit = async (row) => {
    try {
      const d = await api.get(row.id);
      setEditing(d);
      form.reset(Object.fromEntries(Object.keys(EMPTY).map((k) => [k, k === 'id' ? d.id : s(d[k])])));
      setOpen(true);
    } catch (err) {
      showApiError(err);
    }
  };
  const save = async () => {
    if (!form.validate()) return;
    const body = {
      financialYearId: Number(v.financialYearId), fundId: Number(v.fundId), kind: v.kind, entryDate: v.entryDate, fromUpId: Number(v.fromUpId), toUpId: Number(v.toUpId),
      amount: Number(v.amount), resolutionNo: v.resolutionNo || null, resolutionDate: v.resolutionDate, remarks: v.remarks || null,
    };
    const done = await form.submit(() => (v.id ? api.update(v.id, body) : api.create(body)));
    if (done) {
      notifySuccess(v.id ? 'पुनर्विनियोजन नोंद अद्ययावत केली' : 'पुनर्विनियोजन नोंद जोडली');
      setOpen(false);
      crud.reload();
    }
  };
  const setSide = (k) => { form.setField('kind', k); form.setField('fromUpId', ''); form.setField('toUpId', ''); };

  const columns = [
    { header: 'क्रमांक', key: 'srNo', sortKey: 'srNo', className: 'w-20' },
    { header: 'दिनांक', key: 'entryDate', sortKey: 'entryDate', render: (r) => dmy(r.entryDate), excel: (r) => dmy(r.entryDate) },
    { header: 'जमा / खर्च', key: 'kindLabel' },
    { header: 'ज्या खात्यातून', key: 'fromName', sortKey: 'fromName', render: (r) => <span className="font-medium text-slate-900">{r.fromName}{r.fromHeadNo ? <span className="ml-1 text-xs text-slate-500">({r.fromHeadNo})</span> : null}</span> },
    { header: 'ज्या खात्यात', key: 'toName', sortKey: 'toName', render: (r) => <span className="font-medium text-slate-900">{r.toName}{r.toHeadNo ? <span className="ml-1 text-xs text-slate-500">({r.toHeadNo})</span> : null}</span> },
    { header: 'पूनर्विनियोजना रक्कम', key: 'amount', sortKey: 'amount', align: 'right', render: (r) => <b className="tabular-nums">{rs(r.amount)}</b> },
    { header: 'ठराव', key: 'resolutionNo', render: (r) => `${r.resolutionNo || '—'} · ${dmy(r.resolutionDate)}`, excel: (r) => `${r.resolutionNo || ''} ${dmy(r.resolutionDate)}` },
    { header: 'योजना', key: 'fund' },
    { header: 'आर्थिक वर्ष', key: 'financialYear' },
    { header: 'कृती', export: false, align: 'right', render: (r) => <RowActions module={MODULE} row={r} onEdit={openEdit} onDelete={crud.remove} /> },
  ];
  const set = (k) => (x) => setF((o) => ({ ...o, [k]: x ? String(x) : '' }));

  return (
    <>
      <PageHeader
        title="पुनर्विनियोजन व नियतवाटप"
        subtitle="नमुना क्रमांक २"
        description="मंजूर अंदाजपत्रकातील रक्कम एका खात्यातून दुसऱ्या खात्यात वळवणे (ठरावानुसार)"
        actions={can(MODULE, 'create') && <Button icon={Plus} onClick={openAdd}>माहिती जोडा</Button>}
      />
      {(
        <DataTable
          columns={columns}
          fetcher={api.list}
          params={f}
          reloadKey={crud.reloadKey}
          excelName="नमुना २ पुनर्विनियोजन"
          caption="Re-appropriations"
          searchPlaceholder="खाते, ठराव…"
          emptyTitle="या वर्षात पुनर्विनियोजन नोंद नाही"
          emptyAction={can(MODULE, 'create') && <Button icon={Plus} variant="secondary" onClick={openAdd}>माहिती जोडा</Button>}
          filters={
            <>
              <Select className="w-full sm:w-36" aria-label="आर्थिक वर्ष" options={years} value={f.financialYearId} placeholder="सर्व वर्षे" onChange={set('financialYearId')} />
              <Select className="w-full sm:w-48" aria-label="योजना" placeholder="सर्व योजना" options={funds} value={f.fundId} onChange={set('fundId')} />
              <Select className="w-full sm:w-32" aria-label="जमा / खर्च" placeholder="जमा व खर्च" options={KINDS} value={f.kind} onChange={set('kind')} />
            </>
          }
        />
      )}

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        width="max-w-3xl"
        title={v.id ? 'पुनर्विनियोजन नोंद — बदल' : 'पुनर्विनियोजन व नियतवाटप माहिती जोडा'}
        description="ज्या खात्यातून रक्कम वळवायची त्या खात्यात तेवढी शिल्लक असावी लागते"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>रद्द करा</Button>
            <Button type="submit" form={FORM_ID} loading={form.saving}>साठवा</Button>
          </>
        }
      >
        <form id={FORM_ID} noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="grid gap-5 sm:grid-cols-2">
          <FormField id="r-kind" label="जमा / खर्च" required>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5" role="radiogroup">
              {KINDS.map((k) => (
                <button key={k.value} type="button" role="radio" aria-checked={v.kind === k.value} onClick={() => setSide(k.value)} className={cn('h-8 rounded-md px-5 text-sm font-medium', v.kind === k.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800')}>{k.label}</button>
              ))}
            </div>
          </FormField>
          <FormField id="r-date" label="दिनांक" required error={form.errors.entryDate}><Input id="r-date" type="date" value={v.entryDate} error={form.errors.entryDate} onChange={(e) => form.setField('entryDate', e.target.value)} /></FormField>
          <FormField id="r-fy" label="आर्थिक वर्ष" required error={form.errors.financialYearId}><Select id="r-fy" options={years} value={v.financialYearId} error={form.errors.financialYearId} isClearable={false} onChange={(x) => { form.setField('financialYearId', String(x)); form.setField('fromUpId', ''); }} /></FormField>
          <FormField id="r-fund" label="योजनेचे नाव" required error={form.errors.fundId}><Select id="r-fund" options={funds} value={v.fundId} error={form.errors.fundId} isClearable={false} onChange={(x) => { form.setField('fundId', String(x)); form.setField('fromUpId', ''); form.setField('toUpId', ''); }} /></FormField>

          <FormField id="r-from" label="ज्या खात्यातून (उप लेखाशीर्ष)" required error={form.errors.fromUpId} className="sm:col-span-2">
            <Select id="r-from" options={fromOptions} value={v.fromUpId} error={form.errors.fromUpId} isClearable={false}
              placeholder={!v.fundId ? 'आधी योजना निवडा' : fromOptions.length ? undefined : 'या योजनेत शिल्लक असलेले अंदाजपत्रकीय खाते नाही (नमुना १)'}
              onChange={(x) => { form.setField('fromUpId', String(x)); if (String(x) === v.toUpId) form.setField('toUpId', ''); }} />
          </FormField>
          <FormField id="r-to" label="ज्या खात्यात (उप लेखाशीर्ष)" required error={form.errors.toUpId} className="sm:col-span-2">
            <Select id="r-to" options={toOptions} value={v.toUpId} error={form.errors.toUpId} isClearable={false} onChange={(x) => form.setField('toUpId', String(x))} />
          </FormField>

          <div className="grid items-center gap-3 sm:col-span-2 sm:grid-cols-[1fr_auto_1fr]">
            <Position title="पूनर्विनियोजनासाठी उपलब्ध खाते" head={fromHead} after={fromHead && amount ? fromHead.balance - amount : undefined} tone="border-amber-200 bg-amber-50/50" />
            <ArrowRight className="mx-auto hidden size-5 text-slate-400 sm:block" aria-hidden="true" />
            <Position title="रक्कम मिळणारे खाते" head={toHead} after={toHead && amount ? toHead.balance + amount : undefined} tone="border-emerald-200 bg-emerald-50/50" />
          </div>

          <FormField id="r-amount" label="पूनर्विनियोजना रक्कम (₹)" required error={form.errors.amount}><Input id="r-amount" inputMode="decimal" value={v.amount} error={form.errors.amount} onChange={(e) => form.setField('amount', dec(e.target.value))} /></FormField>
          <FormField id="r-resno" label="ठराव क्रमांक" error={form.errors.resolutionNo}><Input id="r-resno" value={v.resolutionNo} maxLength={60} onChange={(e) => form.setField('resolutionNo', e.target.value)} /></FormField>
          <FormField id="r-resdate" label="ठराव दिनांक" required error={form.errors.resolutionDate}><Input id="r-resdate" type="date" value={v.resolutionDate} error={form.errors.resolutionDate} onChange={(e) => form.setField('resolutionDate', e.target.value)} /></FormField>
          <FormField id="r-remarks" label="शेरा" error={form.errors.remarks}><Input id="r-remarks" value={v.remarks} maxLength={255} onChange={(e) => form.setField('remarks', e.target.value)} /></FormField>
        </form>
      </Drawer>
    </>
  );
}

export default function N2ReappropriationPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
