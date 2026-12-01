import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import { mastersApi } from '../../../api/masters';
import PageHeader from '../../../components/layout/PageHeader';
import DataTable from '../../../components/DataTable';
import RowActions from '../../../components/RowActions';
import RequireGp from '../../../components/egram/RequireGp';
import { Badge, Button, Card, Drawer, FormField, Input, Select } from '../../../components/ui';
import cn from '../../../components/ui/cn';
import useForm from '../../../utils/useForm';
import useCrud from '../../../utils/useCrud';
import { notifyError, notifySuccess, showApiError } from '../../../utils/notify';
import { dmy, rs, useFinancialYears } from '../../../utils/egramPrint';
import { today, useFunds } from '../n5/shared';

const MODULE = 'legacy-44';
const FORM_ID = 'n18-form';
const MODES = [
  { value: 'advance', label: 'अग्रीम खर्च' },
  { value: 'cash', label: 'रोख खर्च' },
];
const EMPTY = { id: 0, mode: 'advance', advanceVoucherId: '', entryDate: '', accountId: '', paidTo: '', details: '', amount: '' };
const dec = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
const s = (v) => (v === null || v === undefined ? '' : String(v));
const amt = (v) => (v < 0 ? `−${rs(-v)}` : rs(v));

/** किरकोळ रोकड वही — नमुना १८ petty expense vouchers, against an advance or in cash. */
function Screen() {
  const { can } = useAuth();
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n18(gp.id), [gp.id]);
  const years = useFinancialYears();
  const funds = useFunds();
  const [f, setF] = useState({ financialYearId: '', fundId: '', mode: '' });
  const [summary, setSummary] = useState(null);
  const [advances, setAdvances] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const crud = useCrud(api, (r) => `प्र. क्र. ${r.voucherNo} — ${r.paidTo}`);
  const form = useForm(EMPTY, { entryDate: { required: true }, accountId: { required: true }, paidTo: { required: true }, details: { required: true }, amount: { required: true, rule: 'decimal' } });
  const v = form.values;

  // No year or scheme is pre-selected: the list opens on everything. Advance balances and a new
  // voucher need one year + scheme, so those appear once both filters are chosen; an edited
  // voucher works in its own year + scheme.
  const ready = Boolean(f.financialYearId && f.fundId);
  const ctxFy = editing ? String(editing.financialYearId) : f.financialYearId;
  const ctxFund = editing ? String(editing.fundId) : f.fundId;
  useEffect(() => {
    if (!ready) {
      setSummary(null);
      return;
    }
    api.summary({ financialYearId: f.financialYearId, fundId: f.fundId }).then(setSummary).catch(() => setSummary(null));
  }, [api, ready, f.financialYearId, f.fundId, crud.reloadKey]);
  useEffect(() => {
    if (!ctxFy || !ctxFund) {
      setAdvances([]);
      return;
    }
    api.advances({ financialYearId: ctxFy, fundId: ctxFund }).then(setAdvances).catch(() => setAdvances([]));
  }, [api, ctxFy, ctxFund, crud.reloadKey]);
  useEffect(() => {
    if (!ctxFund) return;
    mastersApi.options('up-lekhashirsh', { transactionType: 'kharch', fundId: ctxFund }).then((l) => setAccounts(l.map((x) => ({ value: x.id, label: x.accountHeadNo ? `${x.name} (${x.accountHeadNo})` : x.name })))).catch(() => setAccounts([]));
  }, [ctxFund]);

  // balance of the chosen advance, with the edited voucher's own amount given back
  const adv = advances.find((a) => String(a.id) === v.advanceVoucherId);
  const back = editing && editing.mode === 'advance' && String(editing.advanceVoucherId) === v.advanceVoucherId ? editing.amount : 0;
  const left = adv ? adv.balance + back : 0;
  const advOptions = advances.filter((a) => a.balance > 0 || String(a.id) === v.advanceVoucherId).map((a) => ({ value: a.id, label: `व्हा. ${a.voucherNo} — ${a.payee} — शिल्लक ${rs(a.balance + (editing && editing.advanceVoucherId === a.id ? editing.amount : 0))}` }));

  const openAdd = () => {
    // a voucher belongs to one year + scheme (its advance balance depends on both)
    if (!ready) return notifyError('आधी आर्थिक वर्ष व योजना निवडा', 'वरील फिल्टरमधून वर्ष व योजना निवडल्यावर खर्च प्रमाणक जोडता येईल.');
    setEditing(null);
    form.reset({ ...EMPTY, mode: advances.some((a) => a.balance > 0) ? 'advance' : 'cash', entryDate: today() });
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
      financialYearId: Number(ctxFy), fundId: Number(ctxFund), mode: v.mode, advanceVoucherId: v.mode === 'advance' && v.advanceVoucherId ? Number(v.advanceVoucherId) : null,
      entryDate: v.entryDate, accountId: Number(v.accountId), paidTo: v.paidTo, details: v.details, amount: Number(v.amount),
    };
    const done = await form.submit(() => (v.id ? api.update(v.id, body) : api.create(body)));
    if (done) {
      notifySuccess(v.id ? 'खर्च प्रमाणक अद्ययावत केले' : 'खर्च प्रमाणक जोडले');
      setOpen(false);
      crud.reload();
    }
  };

  const columns = [
    { header: 'प्र. क्र', key: 'voucherNo', sortKey: 'voucherNo', className: 'w-20' },
    { header: 'आर्थिक वर्ष', key: 'financialYear' },
    { header: 'प्रकार', key: 'modeLabel', render: (r) => <Badge tone={r.mode === 'advance' ? 'brand' : 'neutral'}>{r.modeLabel}</Badge>, excel: (r) => r.modeLabel },
    { header: 'अग्रीम प्रमाणक क्र', key: 'advanceNo', render: (r) => (r.advanceNo ? `व्हा. ${r.advanceNo}` : '—') },
    { header: 'तारीख', key: 'entryDate', sortKey: 'entryDate', render: (r) => dmy(r.entryDate), excel: (r) => dmy(r.entryDate) },
    { header: 'कोणास रक्कम दिली', key: 'paidTo', sortKey: 'paidTo', render: (r) => <span className="font-medium text-slate-900">{r.paidTo}</span> },
    { header: 'तपशील', key: 'details' },
    { header: 'खाते', key: 'account' },
    { header: 'रक्कम', key: 'amount', sortKey: 'amount', align: 'right', render: (r) => <b className="tabular-nums">{rs(r.amount)}</b> },
    { header: 'कृती', export: false, align: 'right', render: (r) => <RowActions module={MODULE} row={r} onEdit={openEdit} onDelete={crud.remove} /> },
  ];
  const set = (k) => (x) => setF((o) => ({ ...o, [k]: x ? String(x) : '' }));

  return (
    <>
      <PageHeader
        title="किरकोळ रोकड वही"
        subtitle="नमुना क्रमांक १८ — खर्च प्रमाणक"
        description="अग्रिमातून (नमुना १२ प्रमाणक) किंवा रोखीने केलेला किरकोळ खर्च; अग्रिमाची शिल्लक आपोआप"
        actions={can(MODULE, 'create') && <Button icon={Plus} onClick={openAdd}>खर्च प्रमाणक जोडा</Button>}
      />
      {summary && (
        <div className="mb-5 grid gap-3 sm:grid-cols-4">
          {[['दिलेले अग्रीम', summary.totals.advance], ['अग्रिमातून खर्च', summary.totals.spent], ['अग्रीम शिल्लक', summary.totals.balance], [`रोख खर्च (${summary.cash.count})`, summary.cash.amount]].map(([l, val]) => (
            <Card key={l} className="p-4"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{l}</p><p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{rs(val)}</p></Card>
          ))}
        </div>
      )}
      {summary?.advances?.length > 0 && (
        <Card className="mb-5 overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-3 text-sm font-semibold text-slate-800">अग्रीमनिहाय शिल्लक</div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <caption className="sr-only">अग्रीमनिहाय शिल्लक</caption>
              <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr>{['अग्रीम प्रमाणक', 'कोणाला', 'दिनांक', 'अग्रीम रक्कम', 'खर्च', 'शिल्लक'].map((h, k) => <th key={h} className={cn('px-3 py-2.5 font-medium', k >= 3 && 'text-right')}>{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100">
                {summary.advances.map((a) => (
                  <tr key={a.id}>
                    <td className="px-3 py-2 font-medium text-slate-900">व्हा. {a.voucherNo}</td><td className="px-3 py-2">{a.payee}</td><td className="px-3 py-2">{dmy(a.issuedDate)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{rs(a.amount)}</td><td className="px-3 py-2 text-right tabular-nums">{rs(a.spent)}</td>
                    <td className={cn('px-3 py-2 text-right font-semibold tabular-nums', a.balance === 0 ? 'text-slate-400' : 'text-emerald-700')}>{rs(a.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {(
        <DataTable
          columns={columns}
          fetcher={api.list}
          params={f}
          reloadKey={crud.reloadKey}
          excelName="नमुना १८ किरकोळ रोकड वही"
          caption="Petty cash"
          searchPlaceholder="नाव, तपशील, खाते…"
          emptyTitle="खर्च प्रमाणक नाही"
          emptyAction={can(MODULE, 'create') && <Button icon={Plus} variant="secondary" onClick={openAdd}>खर्च प्रमाणक जोडा</Button>}
          filters={
            <>
              <Select className="w-full sm:w-36" aria-label="आर्थिक वर्ष" options={years} value={f.financialYearId} placeholder="सर्व वर्षे" onChange={set('financialYearId')} />
              <Select className="w-full sm:w-52" aria-label="योजना" options={funds} value={f.fundId} placeholder="सर्व योजना" onChange={set('fundId')} />
              <Select className="w-full sm:w-36" aria-label="प्रकार" placeholder="सर्व प्रकार" options={MODES} value={f.mode} onChange={set('mode')} />
            </>
          }
        />
      )}

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        width="max-w-2xl"
        title={v.id ? 'खर्च प्रमाणक — बदल' : 'खर्च प्रमाणक (न.क्र १८)'}
        description={`${years.find((y) => String(y.value) === ctxFy)?.label || ''} · ${funds.find((y) => String(y.value) === ctxFund)?.label || ''}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>रद्द करा</Button>
            <Button type="submit" form={FORM_ID} loading={form.saving}>साठवा</Button>
          </>
        }
      >
        <form id={FORM_ID} noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="grid gap-5 sm:grid-cols-2">
          <FormField id="p-mode" label="प्रकार" required className="sm:col-span-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5" role="radiogroup">
              {MODES.map((m) => (
                <button key={m.value} type="button" role="radio" aria-checked={v.mode === m.value} onClick={() => { form.setField('mode', m.value); if (m.value === 'cash') form.setField('advanceVoucherId', ''); }} className={cn('h-8 rounded-md px-5 text-sm font-medium', v.mode === m.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800')}>{m.label}</button>
              ))}
            </div>
          </FormField>
          {v.mode === 'advance' && (
            <>
              <FormField id="p-adv" label="अग्रीम प्रमाणक क्र." required error={form.errors.advanceVoucherId} className="sm:col-span-2">
                <Select id="p-adv" options={advOptions} value={v.advanceVoucherId} error={form.errors.advanceVoucherId} isClearable={false} placeholder={advOptions.length ? undefined : 'या वर्षी / योजनेत शिल्लक असलेले दिलेले प्रमाणक (नमुना १२) नाही'} onChange={(x) => form.setField('advanceVoucherId', String(x))} />
              </FormField>
              {adv && (
                <div className="grid grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:col-span-2">
                  <div><p className="text-xs text-slate-500">अग्रीम रक्कम</p><p className="font-semibold tabular-nums text-slate-900">{rs(adv.amount)}</p></div>
                  <div><p className="text-xs text-slate-500">पूर्वीचा खर्च</p><p className="font-semibold tabular-nums text-slate-900">{rs(adv.amount - left)}</p></div>
                  <div><p className="text-xs text-slate-500">शिल्लक</p><p className={cn('font-semibold tabular-nums', left - (Number(v.amount) || 0) < 0 ? 'text-rose-700' : 'text-emerald-700')}>{rs(left)}{Number(v.amount) ? <span className="ml-1 text-xs font-normal text-slate-500">→ {amt(left - Number(v.amount))}</span> : null}</p></div>
                </div>
              )}
            </>
          )}
          <FormField id="p-date" label="दिनांक" required error={form.errors.entryDate}><Input id="p-date" type="date" value={v.entryDate} error={form.errors.entryDate} onChange={(e) => form.setField('entryDate', e.target.value)} /></FormField>
          <FormField id="p-amount" label="रक्कम (₹)" required error={form.errors.amount}><Input id="p-amount" inputMode="decimal" value={v.amount} error={form.errors.amount} onChange={(e) => form.setField('amount', dec(e.target.value))} /></FormField>
          <FormField id="p-acc" label="खाते नाव" required error={form.errors.accountId} className="sm:col-span-2"><Select id="p-acc" options={accounts} value={v.accountId} error={form.errors.accountId} isClearable={false} onChange={(x) => form.setField('accountId', String(x))} /></FormField>
          <FormField id="p-to" label="कोणास रक्कम दिली" required error={form.errors.paidTo}><Input id="p-to" value={v.paidTo} error={form.errors.paidTo} maxLength={150} onChange={(e) => form.setField('paidTo', e.target.value)} /></FormField>
          <FormField id="p-det" label="तपशील" required error={form.errors.details}><Input id="p-det" value={v.details} error={form.errors.details} maxLength={255} onChange={(e) => form.setField('details', e.target.value)} /></FormField>
        </form>
      </Drawer>
    </>
  );
}

export default function N18PettyCashPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
