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
import { monthLabel } from './N19AttendancePage';

const MODULE = 'legacy-44';
const FORM_ID = 'n19-v-form';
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
const EMPTY = { fundId: '', month: '', attendanceId: '', payDate: '', work: '', accountId: '', penalty: '', paymentMode: 'cash', bankId: '', chequeNo: '', chequeDate: '', ref1: '', ref2: '' };
const dec = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');

/** रोजंदारीवरील मजुरांची खर्च पावती (व्हाउचर) — नमुना १९ wage vouchers. */
function Screen() {
  const { can } = useAuth();
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n19(gp.id).vouchers, [gp.id]);
  const payableApi = useMemo(() => egramApi.n19(gp.id).payable, [gp.id]);
  const banksApi = useMemo(() => egramApi.master(gp.id, 'banks'), [gp.id]);
  const years = useFinancialYears();
  const funds = useFunds();
  const [f, setF] = useState({ financialYearId: '', fundId: '', state: 'all' }); // cancelled entries are listed too (marked); the स्थिती filter narrows it
  const [reload, setReload] = useState(0);
  const [open, setOpen] = useState(false);
  const [payable, setPayable] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [banks, setBanks] = useState([]);
  const [cancelling, setCancelling] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const form = useForm(EMPTY, { fundId: { required: true }, attendanceId: { required: true }, payDate: { required: true }, work: { required: true }, accountId: { required: true } });
  const v = form.values;

  // no year is pre-selected: the list opens on every year
  useEffect(() => {
    if (!open || !v.month) { setPayable([]); return; }
    payableApi(v.month).then(setPayable).catch(() => setPayable([]));
  }, [open, payableApi, v.month]);
  useEffect(() => {
    if (!open || !v.fundId) { setAccounts([]); return; }
    mastersApi.options('up-lekhashirsh', { transactionType: 'kharch', fundId: v.fundId }).then((l) => setAccounts(l.map((x) => ({ value: x.id, label: x.accountHeadNo ? `${x.name} (${x.accountHeadNo})` : x.name })))).catch(() => setAccounts([]));
  }, [open, v.fundId]);
  useEffect(() => {
    if (!open) return;
    banksApi.options().then((l) => setBanks(l.map((b) => ({ value: b.id, label: b.label })))).catch(() => setBanks([]));
  }, [open, banksApi]);

  const att = payable.find((p) => String(p.id) === v.attendanceId);
  const gross = att && att.dailyWage !== null ? att.dailyWage * att.present : 0;
  const net = gross - (Number(v.penalty) || 0);
  const attOptions = payable.map((p) => ({ value: p.id, label: `${p.worker} (${p.post}) — ${p.present} दिवस${p.dailyWage === null ? ' — मजुरी ठरवलेली नाही' : ` × ₹${p.dailyWage}`}` }));

  const openAdd = () => {
    form.reset({ ...EMPTY, fundId: f.fundId || (funds.find((x) => /ग्रामनिधी/.test(x.label)) ? String(funds.find((x) => /ग्रामनिधी/.test(x.label)).value) : ''), month: thisMonth(), payDate: today() });
    setOpen(true);
  };
  const save = async () => {
    if (!form.validate()) return;
    const body = {
      fundId: Number(v.fundId), attendanceId: Number(v.attendanceId), payDate: v.payDate, work: v.work, accountId: Number(v.accountId), penalty: Number(v.penalty) || 0,
      paymentMode: v.paymentMode, bankId: v.paymentMode === 'cash' ? null : Number(v.bankId) || null, chequeNo: v.paymentMode === 'cheque' ? v.chequeNo : null, chequeDate: v.paymentMode === 'cheque' ? v.chequeDate : null,
      ref1: v.paymentMode === 'neft' ? v.ref1 : null, ref2: v.paymentMode === 'neft' ? v.ref2 : null,
    };
    const done = await form.submit(() => api.create(body));
    if (done) {
      notifySuccess('खर्च पावती तयार केली');
      setOpen(false);
      setReload((k) => k + 1);
    }
  };
  const cancel = async () => {
    setBusy(true);
    try {
      await api.cancel(cancelling.id, reason.trim());
      notifySuccess('प्रमाणक रद्द केले');
      setCancelling(null);
      setReload((k) => k + 1);
    } catch (err) {
      showApiError(err);
    } finally {
      setBusy(false);
    }
  };

  const columns = [
    { header: 'व्हा क्र', key: 'voucherNo', sortKey: 'voucherNo', className: 'w-20' },
    { header: 'फंडाचे नाव', key: 'fund' },
    { header: 'मजुराचे नाव', key: 'worker', sortKey: 'worker', render: (r) => <span className="font-medium text-slate-900">{r.worker}</span> },
    { header: 'महीना', key: 'month', render: (r) => monthLabel(r.month), excel: (r) => monthLabel(r.month) },
    { header: 'पगार तारीख', key: 'payDate', sortKey: 'payDate', render: (r) => dmy(r.payDate), excel: (r) => dmy(r.payDate) },
    { header: 'खाते नाव', key: 'account' },
    { header: 'दिवस × दर', key: 'days', render: (r) => `${r.days} × ${rs(r.dailyRate)}`, excel: (r) => `${r.days} × ${r.dailyRate}` },
    { header: 'दंड', key: 'penalty', align: 'right', render: (r) => (r.penalty ? rs(r.penalty) : '—') },
    { header: 'अदा रक्कम', key: 'net', sortKey: 'net', align: 'right', render: (r) => <b className={cn('tabular-nums', r.cancelled && 'text-slate-400 line-through')}>{rs(r.net)}</b> },
    { header: 'अदा प्रकार', key: 'paymentModeLabel', render: (r) => `${r.paymentModeLabel}${r.chequeNo ? ` ${r.chequeNo}` : ''}` },
    { header: 'स्थिती', key: 'cancelled', render: (r) => (r.cancelled ? <Badge tone="danger">रद्द</Badge> : <Badge tone="success">वैध</Badge>), excel: (r) => (r.cancelled ? 'रद्द' : 'वैध') },
    { header: 'कृती', export: false, align: 'right', render: (r) => (!r.cancelled && can(MODULE, 'delete') ? <IconButton icon={Ban} label="रद्द करा" onClick={() => { setReason(''); setCancelling(r); }} /> : null) },
  ];
  const set = (k) => (x) => setF((o) => ({ ...o, [k]: x ? String(x) : '' }));

  return (
    <>
      <PageHeader title="रोजंदारीवरील मजुरांची खर्च पावती" subtitle="नमुना क्रमांक १९ — व्हाउचर" description="हजेरीवरून मजुरी: हजर दिवस × मजुरी − दंड. ही रक्कम रोकड वही (नमुना ५) व नमुना ३ / ६ मध्ये खर्च म्हणून येते." actions={can(MODULE, 'create') && <Button icon={Plus} onClick={openAdd}>खर्च पावती जोडा</Button>} />
      {(
        <DataTable
          columns={columns}
          fetcher={api.list}
          params={f}
          reloadKey={reload}
          excelName="नमुना १९ खर्च पावती"
          caption="Wage vouchers"
          searchPlaceholder="मजूर, काम, खाते…"
          emptyTitle="खर्च पावती नाही"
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
        width="max-w-2xl"
        title="रोजंदारीवरील मजुरांची खर्च पावती (न.क्र. १९)"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>रद्द करा</Button>
            <Button type="submit" form={FORM_ID} loading={form.saving}>साठवा</Button>
          </>
        }
      >
        <form id={FORM_ID} noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="grid gap-5 sm:grid-cols-2">
          <FormField id="w-fund" label="योजनेचे नाव (फंडाचे नाव)" required error={form.errors.fundId}><Select id="w-fund" options={funds} value={v.fundId} error={form.errors.fundId} isClearable={false} onChange={(x) => { form.setField('fundId', String(x)); form.setField('accountId', ''); }} /></FormField>
          <FormField id="w-month" label="महीना" required><Input id="w-month" type="month" value={v.month} onChange={(e) => { form.setField('month', e.target.value); form.setField('attendanceId', ''); }} /></FormField>
          <FormField id="w-att" label="कर्मचाऱ्याचे नाव (हजेरी)" required error={form.errors.attendanceId} className="sm:col-span-2">
            <Select id="w-att" options={attOptions} value={v.attendanceId} error={form.errors.attendanceId} isClearable={false} placeholder={attOptions.length ? undefined : 'या महिन्याची पगार न दिलेली हजेरी नाही'}
              onChange={(x) => { form.setField('attendanceId', String(x)); const p = payable.find((q) => q.id === Number(x)); if (p && !v.work) form.setField('work', p.work); }} />
          </FormField>
          {att && (
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:col-span-2 sm:grid-cols-4">
              <div><p className="text-xs text-slate-500">स्त्री/पुरुष · पदनाम</p><p className="font-medium text-slate-900">{att.gender === 'female' ? 'स्त्री' : 'पुरुष'} · {att.post}</p></div>
              <div><p className="text-xs text-slate-500">रक्कम प्रती दिवस</p><p className="font-semibold tabular-nums text-slate-900">{att.dailyWage === null ? '—' : rs(att.dailyWage)}</p></div>
              <div><p className="text-xs text-slate-500">हजर दिवस</p><p className="font-semibold tabular-nums text-slate-900">{att.present}</p></div>
              <div><p className="text-xs text-slate-500">एकूण → अदा</p><p className="font-semibold tabular-nums text-slate-900">{rs(gross)} → <span className={net < 0 ? 'text-rose-700' : 'text-emerald-700'}>{rs(net)}</span></p></div>
            </div>
          )}
          <FormField id="w-date" label="पगार तारीख" required error={form.errors.payDate}><Input id="w-date" type="date" value={v.payDate} error={form.errors.payDate} onChange={(e) => form.setField('payDate', e.target.value)} /></FormField>
          <FormField id="w-pen" label="दंड रक्कम (₹)" error={form.errors.penalty}><Input id="w-pen" inputMode="decimal" value={v.penalty} error={form.errors.penalty} onChange={(e) => form.setField('penalty', dec(e.target.value))} /></FormField>
          <FormField id="w-work" label="कामाचे नाव" required error={form.errors.work}><Input id="w-work" value={v.work} error={form.errors.work} maxLength={255} onChange={(e) => form.setField('work', e.target.value)} /></FormField>
          <FormField id="w-acc" label="खाते नाव" required error={form.errors.accountId}><Select id="w-acc" options={accounts} value={v.accountId} error={form.errors.accountId} isClearable={false} onChange={(x) => form.setField('accountId', String(x))} /></FormField>
          <FormField id="w-mode" label="अदा प्रकार" required className="sm:col-span-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5" role="radiogroup">
              {PAY.map((m) => (
                <button key={m.value} type="button" role="radio" aria-checked={v.paymentMode === m.value} onClick={() => form.setField('paymentMode', m.value)} className={cn('h-8 rounded-md px-4 text-sm font-medium', v.paymentMode === m.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800')}>{m.label}</button>
              ))}
            </div>
          </FormField>
          {v.paymentMode !== 'cash' && (
            <FormField id="w-bank" label="बँकेचे नाव" required error={form.errors.bankId}><Select id="w-bank" options={banks} value={v.bankId} error={form.errors.bankId} isClearable={false} onChange={(x) => form.setField('bankId', String(x))} /></FormField>
          )}
          {v.paymentMode === 'cheque' && (
            <>
              <FormField id="w-chq" label="चेक नंबर" required error={form.errors.chequeNo}><Input id="w-chq" inputMode="numeric" maxLength={6} value={v.chequeNo} error={form.errors.chequeNo} onChange={(e) => form.setField('chequeNo', e.target.value.replace(/\D/g, ''))} /></FormField>
              <FormField id="w-chqd" label="चेक दिनांक" required error={form.errors.chequeDate}><Input id="w-chqd" type="date" value={v.chequeDate} error={form.errors.chequeDate} onChange={(e) => form.setField('chequeDate', e.target.value)} /></FormField>
            </>
          )}
          {v.paymentMode === 'neft' && (
            <>
              <FormField id="w-r1" label="NEFT/RTGS REF1" required error={form.errors.ref1}><Input id="w-r1" value={v.ref1} error={form.errors.ref1} maxLength={60} onChange={(e) => form.setField('ref1', e.target.value)} /></FormField>
              <FormField id="w-r2" label="NEFT/RTGS REF2" error={form.errors.ref2}><Input id="w-r2" value={v.ref2} maxLength={60} onChange={(e) => form.setField('ref2', e.target.value)} /></FormField>
            </>
          )}
        </form>
      </Drawer>

      <Modal
        open={Boolean(cancelling)}
        onClose={() => setCancelling(null)}
        title={cancelling ? `व्हा. ${cancelling.voucherNo} (${cancelling.worker}) रद्द करायचे?` : ''}
        description="रद्द केलेली पावती रोकड वहीतून निघते व ती हजेरी पुन्हा पगारासाठी उपलब्ध होते"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelling(null)}>मागे</Button>
            <Button variant="danger" loading={busy} disabled={reason.trim().length < 3} onClick={cancel}>पावती रद्द करा</Button>
          </>
        }
      >
        <FormField id="n19-cancel" label="रद्द करण्याचे कारण" required>
          <Textarea id="n19-cancel" data-autofocus rows={3} maxLength={255} value={reason} onChange={(e) => setReason(e.target.value)} />
        </FormField>
      </Modal>
    </>
  );
}

export default function N19VouchersPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
