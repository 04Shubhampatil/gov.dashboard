import { useEffect, useMemo, useState } from 'react';
import { Ban, Plus } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import { mastersApi } from '../../../api/masters';
import PageHeader from '../../../components/layout/PageHeader';
import DataTable from '../../../components/DataTable';
import RequireGp from '../../../components/egram/RequireGp';
import { Badge, Button, Drawer, FormField, IconButton, Input, Modal, Select, Textarea } from '../../../components/ui';
import cn from '../../../components/ui/cn';
import useForm from '../../../utils/useForm';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { dmy, rs, useFinancialYears } from '../../../utils/egramPrint';
import { thisMonth, today, useFunds } from '../n5/shared';
import { monthLabel } from '../n19/N19AttendancePage';

const MODULE = 'legacy-44';
const FORM_ID = 'n21-form';
const PAY = [
  { value: 'cash', label: 'रोख' },
  { value: 'cheque', label: 'चेक' },
  { value: 'neft', label: 'NEFT / RTGS' },
];
const STATES = [
  { value: 'valid', label: 'वैध' },
  { value: 'cancelled', label: 'रद्द' },
  { value: 'all', label: 'सर्व' },
];
export const EARN = [['basic', 'मूळ वेतन'], ['da', 'महागाई भत्ता'], ['hra', 'घरभाडे भत्ता'], ['otherAllowance', 'इतर भत्ते']];
export const DED = [['pf', 'भविष्य निर्वाह निधी'], ['professionalTax', 'व्यवसाय कर'], ['incomeTax', 'आयकर'], ['advanceRecovery', 'अग्रिम वसुली'], ['otherDeduction', 'इतर कपात']];
const EMPTY = { fundId: '', employeeId: '', month: '', payDate: '', accountId: '', ...Object.fromEntries([...EARN, ...DED].map(([k]) => [k, ''])), paymentMode: 'cash', bankId: '', chequeNo: '', chequeDate: '', ref1: '', remarks: '' };
const dec = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
const sum = (v, list) => list.reduce((s, [k]) => s + (Number(v[k]) || 0), 0);

/** कर्मचारी पगार (व्हाऊचर) — नमुना २१ monthly salary vouchers. */
function Screen() {
  const { can } = useAuth();
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n21(gp.id), [gp.id]);
  const empApi = useMemo(() => egramApi.master(gp.id, 'n13-employees'), [gp.id]);
  const banksApi = useMemo(() => egramApi.master(gp.id, 'banks'), [gp.id]);
  const years = useFinancialYears();
  const funds = useFunds();
  const [f, setF] = useState({ financialYearId: '', fundId: '', state: 'all' }); // cancelled entries are listed too (marked); the स्थिती filter narrows it
  const [reload, setReload] = useState(0);
  const [open, setOpen] = useState(false);
  const [employees, setEmployees] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [banks, setBanks] = useState([]);
  const [info, setInfo] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const form = useForm(EMPTY, { fundId: { required: true }, employeeId: { required: true }, month: { required: true }, payDate: { required: true }, accountId: { required: true }, basic: { required: true, rule: 'decimal' } });
  const v = form.values;

  // no year is pre-selected: the list opens on every year
  useEffect(() => {
    if (!open) return;
    empApi.options().then((l) => setEmployees(l.map((e) => ({ value: e.id, label: e.label })))).catch(() => setEmployees([]));
    banksApi.options().then((l) => setBanks(l.map((b) => ({ value: b.id, label: b.label })))).catch(() => setBanks([]));
  }, [open, empApi, banksApi]);
  useEffect(() => {
    if (!open || !v.fundId) { setAccounts([]); return; }
    mastersApi.options('up-lekhashirsh', { transactionType: 'kharch', fundId: v.fundId }).then((l) => setAccounts(l.map((x) => ({ value: x.id, label: x.accountHeadNo ? `${x.name} (${x.accountHeadNo})` : x.name })))).catch(() => setAccounts([]));
  }, [open, v.fundId]);
  // pre-fill the basic pay from the employee's वेतनमान for that month
  useEffect(() => {
    if (!open || !v.employeeId || !v.month) { setInfo(null); return undefined; }
    // ignore a reply that arrives after the employee or month has changed again
    let stale = false;
    api.defaults({ employeeId: v.employeeId, month: v.month }).then((d) => {
      if (stale) return;
      setInfo(d);
      if (d.basic) form.setField('basic', String(d.basic.pay));
    }).catch(() => { if (!stale) setInfo(null); });
    return () => { stale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, api, v.employeeId, v.month]);

  const gross = sum(v, EARN);
  const ded = sum(v, DED);
  const net = gross - ded;

  const openAdd = () => {
    const gram = funds.find((x) => /ग्रामनिधी/.test(x.label));
    form.reset({ ...EMPTY, fundId: f.fundId || (gram ? String(gram.value) : ''), month: thisMonth(), payDate: today() });
    setInfo(null);
    setOpen(true);
  };
  const save = async () => {
    if (!form.validate()) return;
    const body = {
      fundId: Number(v.fundId), employeeId: Number(v.employeeId), month: v.month, payDate: v.payDate, accountId: Number(v.accountId),
      ...Object.fromEntries([...EARN, ...DED].map(([k]) => [k, Number(v[k]) || 0])),
      paymentMode: v.paymentMode, bankId: v.paymentMode === 'cash' ? null : Number(v.bankId) || null, chequeNo: v.paymentMode === 'cheque' ? v.chequeNo : null, chequeDate: v.paymentMode === 'cheque' ? v.chequeDate : null,
      ref1: v.paymentMode === 'neft' ? v.ref1 : null, remarks: v.remarks || null,
    };
    const done = await form.submit(() => api.create(body));
    if (done) { notifySuccess('पगार प्रमाणक तयार केले'); setOpen(false); setReload((k) => k + 1); }
  };
  const cancel = async () => {
    setBusy(true);
    try { await api.cancel(cancelling.id, reason.trim()); notifySuccess('प्रमाणक रद्द केले'); setCancelling(null); setReload((k) => k + 1); } catch (err) { showApiError(err); } finally { setBusy(false); }
  };

  const columns = [
    { header: 'व्हा. क्र.', key: 'voucherNo', sortKey: 'voucherNo', className: 'w-20' },
    { header: 'कर्मचारी', key: 'employee', sortKey: 'employee', render: (r) => <span className="font-medium text-slate-900">{r.employee}<span className="block text-xs font-normal text-slate-500">{r.post}</span></span>, excel: (r) => r.employee },
    { header: 'महिना', key: 'month', sortKey: 'month', render: (r) => monthLabel(r.month), excel: (r) => monthLabel(r.month) },
    { header: 'पगार दिनांक', key: 'payDate', render: (r) => dmy(r.payDate), excel: (r) => dmy(r.payDate) },
    { header: 'योजना', key: 'fund' },
    { header: 'एकूण वेतन', key: 'gross', align: 'right', render: (r) => rs(r.gross) },
    { header: 'कपात', key: 'deductions', align: 'right', render: (r) => rs(r.deductions) },
    { header: 'निव्वळ वेतन', key: 'net', sortKey: 'net', align: 'right', render: (r) => <b className={cn('tabular-nums', r.cancelled && 'text-slate-400 line-through')}>{rs(r.net)}</b> },
    { header: 'अदा प्रकार', key: 'paymentModeLabel' },
    { header: 'स्थिती', key: 'cancelled', render: (r) => (r.cancelled ? <Badge tone="danger">रद्द</Badge> : <Badge tone="success">वैध</Badge>), excel: (r) => (r.cancelled ? 'रद्द' : 'वैध') },
    { header: 'कृती', export: false, align: 'right', render: (r) => (!r.cancelled && can(MODULE, 'delete') ? <IconButton icon={Ban} label="रद्द करा" onClick={() => { setReason(''); setCancelling(r); }} /> : null) },
  ];
  const set = (k) => (x) => setF((o) => ({ ...o, [k]: x ? String(x) : '' }));
  const amountField = ([k, l]) => (
    <FormField key={k} id={`s-${k}`} label={`${l} (₹)`} required={k === 'basic'} error={form.errors[k]}><Input id={`s-${k}`} inputMode="decimal" value={v[k]} error={form.errors[k]} onChange={(e) => form.setField(k, dec(e.target.value))} /></FormField>
  );

  return (
    <>
      <PageHeader title="कर्मचारी पगार (व्हाऊचर)" subtitle="नमुना क्रमांक २१" description="कर्मचाऱ्यांचा मासिक पगार; रक्कम रोकड वही (नमुना ५) व नमुना ३ / ६ मध्ये खर्च म्हणून येते. मूळ वेतन नमुना १३ वेतनमानातून." actions={can(MODULE, 'create') && <Button icon={Plus} onClick={openAdd}>पगार प्रमाणक जोडा</Button>} />
      {(
        <DataTable
          columns={columns}
          fetcher={api.list}
          params={f}
          reloadKey={reload}
          excelName="नमुना २१ कर्मचारी पगार"
          caption="Salaries"
          searchPlaceholder="कर्मचारी, खाते…"
          emptyTitle="पगार प्रमाणक नाही"
          filters={
            <>
              <Select className="w-full sm:w-36" aria-label="आर्थिक वर्ष" options={years} value={f.financialYearId} placeholder="सर्व वर्षे" onChange={set('financialYearId')} />
              <Select className="w-full sm:w-48" aria-label="योजना" placeholder="सर्व योजना" options={funds} value={f.fundId} onChange={set('fundId')} />
              <Select className="w-full sm:w-28" aria-label="स्थिती" options={STATES} value={f.state} isClearable={false} onChange={set('state')} />
            </>
          }
        />
      )}

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        width="max-w-3xl"
        title="कर्मचारी पगार प्रमाणक (न.क्र. २१)"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>रद्द करा</Button>
            <Button type="submit" form={FORM_ID} loading={form.saving}>साठवा</Button>
          </>
        }
      >
        <form id={FORM_ID} noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="grid gap-5 sm:grid-cols-2 [&>*]:min-w-0">
          <FormField id="s-emp" label="कर्मचारी" required error={form.errors.employeeId} className="sm:col-span-2">
            <Select id="s-emp" options={employees} value={v.employeeId} error={form.errors.employeeId} isClearable={false} placeholder={employees.length ? undefined : "आधी नमुना १३ 'कर्मचारी माहिती' भरा"} onChange={(x) => { form.setField('employeeId', String(x)); form.setField('basic', ''); }} />
          </FormField>
          <FormField id="s-month" label="पगाराचा महिना" required error={form.errors.month}><Input id="s-month" type="month" value={v.month} error={form.errors.month} onChange={(e) => { form.setField('month', e.target.value); form.setField('basic', ''); }} /></FormField>
          <FormField id="s-date" label="पगार दिनांक" required error={form.errors.payDate}><Input id="s-date" type="date" value={v.payDate} error={form.errors.payDate} onChange={(e) => form.setField('payDate', e.target.value)} /></FormField>
          {info && (
            <p className={cn('rounded-lg px-3 py-2 text-sm sm:col-span-2', info.paidVoucher ? 'bg-rose-50 text-rose-800' : 'bg-slate-50 text-slate-600')}>
              {info.post} · {info.paidVoucher ? `या महिन्याचा पगार व्हा. ${info.paidVoucher} ने आधीच दिला आहे` : info.basic ? `वेतनमान ₹${info.basic.pay.toLocaleString('en-IN')} (${dmy(info.basic.effectiveDate)} पासून)` : 'या कर्मचाऱ्याचे वेतनमान नोंदवलेले नाही — मूळ वेतन लिहा'}
            </p>
          )}
          <FormField id="s-fund" label="योजनेचे नाव" required error={form.errors.fundId}><Select id="s-fund" options={funds} value={v.fundId} error={form.errors.fundId} isClearable={false} onChange={(x) => { form.setField('fundId', String(x)); form.setField('accountId', ''); }} /></FormField>
          <FormField id="s-acc" label="खाते नाव" required error={form.errors.accountId}><Select id="s-acc" options={accounts} value={v.accountId} error={form.errors.accountId} isClearable={false} onChange={(x) => form.setField('accountId', String(x))} /></FormField>
          <div className="sm:col-span-2"><p className="mb-2 text-sm font-semibold text-slate-800">वेतन</p><div className="grid grid-cols-2 gap-4 lg:grid-cols-4 [&>*]:min-w-0">{EARN.map(amountField)}</div></div>
          <div className="sm:col-span-2"><p className="mb-2 text-sm font-semibold text-slate-800">कपात</p><div className="grid grid-cols-2 gap-4 lg:grid-cols-3 [&>*]:min-w-0">{DED.map(amountField)}</div></div>
          <div className="grid grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:col-span-2">
            <div><p className="text-xs text-slate-500">एकूण वेतन</p><p className="font-semibold tabular-nums text-slate-900">{rs(gross)}</p></div>
            <div><p className="text-xs text-slate-500">एकूण कपात</p><p className="font-semibold tabular-nums text-slate-900">{rs(ded)}</p></div>
            <div><p className="text-xs text-slate-500">निव्वळ वेतन</p><p className={cn('font-semibold tabular-nums', net < 0 ? 'text-rose-700' : 'text-emerald-700')}>{net < 0 ? `−${rs(-net)}` : rs(net)}</p></div>
          </div>
          <FormField id="s-mode" label="अदा प्रकार" required className="sm:col-span-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5" role="radiogroup">
              {PAY.map((m) => (
                <button key={m.value} type="button" role="radio" aria-checked={v.paymentMode === m.value} onClick={() => form.setField('paymentMode', m.value)} className={cn('h-8 rounded-md px-4 text-sm font-medium', v.paymentMode === m.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800')}>{m.label}</button>
              ))}
            </div>
          </FormField>
          {v.paymentMode !== 'cash' && <FormField id="s-bank" label="बँकेचे नाव" required error={form.errors.bankId}><Select id="s-bank" options={banks} value={v.bankId} error={form.errors.bankId} isClearable={false} onChange={(x) => form.setField('bankId', String(x))} /></FormField>}
          {v.paymentMode === 'cheque' && (
            <>
              <FormField id="s-chq" label="चेक नंबर" required error={form.errors.chequeNo}><Input id="s-chq" inputMode="numeric" maxLength={6} value={v.chequeNo} error={form.errors.chequeNo} onChange={(e) => form.setField('chequeNo', e.target.value.replace(/\D/g, ''))} /></FormField>
              <FormField id="s-chqd" label="चेक दिनांक" required error={form.errors.chequeDate}><Input id="s-chqd" type="date" value={v.chequeDate} error={form.errors.chequeDate} onChange={(e) => form.setField('chequeDate', e.target.value)} /></FormField>
            </>
          )}
          {v.paymentMode === 'neft' && <FormField id="s-ref" label="NEFT/RTGS संदर्भ" required error={form.errors.ref1}><Input id="s-ref" value={v.ref1} error={form.errors.ref1} maxLength={60} onChange={(e) => form.setField('ref1', e.target.value)} /></FormField>}
          <FormField id="s-rem" label="शेरा" className="sm:col-span-2"><Input id="s-rem" value={v.remarks} maxLength={255} onChange={(e) => form.setField('remarks', e.target.value)} /></FormField>
        </form>
      </Drawer>

      <Modal
        open={Boolean(cancelling)}
        onClose={() => setCancelling(null)}
        title={cancelling ? `पगार व्हा. ${cancelling.voucherNo} (${cancelling.employee}) रद्द करायचे?` : ''}
        description="रद्द केलेले प्रमाणक रोकड वहीतून निघते व त्या महिन्याचा पगार पुन्हा देता येतो"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelling(null)}>मागे</Button>
            <Button variant="danger" loading={busy} disabled={reason.trim().length < 3} onClick={cancel}>प्रमाणक रद्द करा</Button>
          </>
        }
      >
        <FormField id="n21-cancel" label="रद्द करण्याचे कारण" required><Textarea id="n21-cancel" data-autofocus rows={3} maxLength={255} value={reason} onChange={(e) => setReason(e.target.value)} /></FormField>
      </Modal>
    </>
  );
}

export default function N21SalariesPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
