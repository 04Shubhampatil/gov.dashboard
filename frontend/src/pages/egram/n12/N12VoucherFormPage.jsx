import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Calculator, Loader2, UserPlus } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import { mastersApi } from '../../../api/masters';
import { apiError } from '../../../api/client';
import RequireGp from '../../../components/egram/RequireGp';
import { Button, Card, EmptyState, FormField, IconButton, Input, Modal, NativeSelect, Select, Textarea } from '../../../components/ui';
import cn from '../../../components/ui/cn';
import useForm from '../../../utils/useForm';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { rs, useFinancialYears } from '../../../utils/egramPrint';

const MODULE = 'legacy-90';
const today = () => new Date().toISOString().slice(0, 10);
const dec = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
const s = (v) => (v === null || v === undefined ? '' : String(v));
const n = (v) => Number(v) || 0;
const MODES = [
  { value: 'cash', label: 'रोख' },
  { value: 'cheque', label: 'चेक' },
  { value: 'neft', label: 'NEFT' },
  { value: 'rtgs', label: 'RTGS' },
];
const EMPTY = {
  financialYearId: '', fundId: '', voucherNo: '', expenseDate: today(), supplierId: '', payeeName: '', accountId: '', expenseType: 'other', purpose: '', resolutionNo: '', resolutionDate: '',
  budgetProvision: '', previousExpense: '', itemId: '', itemName: '', unit: '', rate: '', quantity: '', baseAmount: '',
  cgstPct: '', sgstPct: '', securityDeposit: '', labourCess: '', insurance: '', royalty: '', otherCharges: '', fees: '',
  dedGstPct: '', dedIncomeTaxPct: '', dedSecurityPct: '', dedLabourPct: '', dedInsurancePct: '', dedRoyalty: '', dedOther: '', paidAmount: '',
  paymentMode: 'cash', bankId: '', chequeBookId: '', chequeNo: '', paymentDate: '', ref1: '', ref2: '', schemeNo: '', schemeDate: '',
};
const NUMERIC = ['budgetProvision', 'previousExpense', 'rate', 'quantity', 'baseAmount', 'cgstPct', 'sgstPct', 'securityDeposit', 'labourCess', 'insurance', 'royalty', 'otherCharges', 'fees', 'dedGstPct', 'dedIncomeTaxPct', 'dedSecurityPct', 'dedLabourPct', 'dedInsurancePct', 'dedRoyalty', 'dedOther', 'paidAmount'];

function Section({ title, description, children, actions }) {
  return (
    <Card className="p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </Card>
  );
}

/** Money row: label, optional % input, amount shown. */
function Row({ label, pctField, amtField, v, set, errors, computed, readOnlyAmt }) {
  return (
    <tr>
      <td className="px-3 py-2 text-slate-800">{label}</td>
      <td className="px-3 py-2">{pctField && <Input aria-label={`${label} %`} inputMode="decimal" className="h-9 w-24" value={v[pctField]} error={errors[pctField]} onChange={(e) => set(pctField, dec(e.target.value))} />}</td>
      <td className="px-3 py-2 text-right">
        {amtField && !readOnlyAmt ? (
          <Input aria-label={label} inputMode="decimal" className="h-9 w-32 text-right" value={v[amtField]} error={errors[amtField]} onChange={(e) => set(amtField, dec(e.target.value))} />
        ) : (
          <span className="tabular-nums">{rs(computed)}</span>
        )}
      </td>
    </tr>
  );
}

function QuickSupplier({ open, onClose, gpId, onCreated }) {
  const [v, setV] = useState({ name: '', mobile: '' });
  const [err, setErr] = useState({});
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) {
      setV({ name: '', mobile: '' });
      setErr({});
    }
  }, [open]);
  const save = async () => {
    const e = {};
    if (!v.name.trim()) e.name = 'नाव आवश्यक';
    if (v.mobile && !/^[6-9]\d{9}$/.test(v.mobile)) e.mobile = '१० अंकी मोबाईल क्रमांक';
    setErr(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      const p = await egramApi.master(gpId, 'suppliers').create({ name: v.name.trim(), mobile: v.mobile || null });
      notifySuccess('पुरवठादार नोंदवला');
      onCreated(p);
    } catch (x) {
      showApiError(x);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title="नवीन पुरवठादार" icon={<UserPlus className="size-5 text-ad-primary" aria-hidden="true" />} footer={<><Button variant="secondary" onClick={onClose}>रद्द करा</Button><Button loading={saving} onClick={save}>साठवा</Button></>}>
      <div className="flex flex-col gap-4">
        <FormField id="qs-name" label="पुरवठादाराचे नाव" required error={err.name}><Input id="qs-name" data-autofocus value={v.name} error={err.name} onChange={(e) => setV((x) => ({ ...x, name: e.target.value }))} /></FormField>
        <FormField id="qs-mobile" label="मोबाईल क्रमांक" error={err.mobile}><Input id="qs-mobile" inputMode="numeric" maxLength={10} value={v.mobile} error={err.mobile} onChange={(e) => setV((x) => ({ ...x, mobile: e.target.value.replace(/\D/g, '') }))} /></FormField>
      </div>
    </Modal>
  );
}

function Screen() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const { can } = useAuth();
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n12(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [funds, setFunds] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [opts, setOpts] = useState(null);
  const [loadErr, setLoadErr] = useState(null);
  const [calc, setCalc] = useState(null);
  const [calcBusy, setCalcBusy] = useState(false);
  const [usedCheques, setUsedCheques] = useState([]);
  const [quick, setQuick] = useState(false);
  const [payeeMode, setPayeeMode] = useState('supplier'); // supplier | name
  const form = useForm(EMPTY, { financialYearId: { required: true }, fundId: { required: true }, expenseDate: { required: true }, accountId: { required: true }, purpose: { required: true } });
  const v = form.values;
  const set = form.setField;
  const sel = (k) => (x) => set(k, x === '' || x === null || x === undefined ? '' : String(x));
  const setNum = (k) => (e) => set(k, dec(e.target.value));

  useEffect(() => {
    mastersApi.options('fund-name').then((l) => setFunds(l.map((x) => ({ value: x.id, label: x.name })))).catch(() => {});
    mastersApi.options('up-lekhashirsh', { transactionType: 'kharch' }).then((l) => setAccounts(l.map((x) => ({ value: x.id, label: x.accountHeadNo ? `${x.name} (${x.accountHeadNo})` : x.name })))).catch(() => {});
  }, []);

  // options + (edit) the voucher
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const o = await api.options();
        if (cancelled) return;
        setOpts(o);
        if (editing) {
          const d = await api.get(id);
          if (cancelled) return;
          form.reset({ ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, s(d[k])])) });
          setPayeeMode(d.supplierId ? 'supplier' : 'name');
        } else {
          const cur = years.find((y) => y.isCurrent) || years[0];
          if (cur) set('financialYearId', String(cur.value));
        }
      } catch (err) {
        if (!cancelled) setLoadErr(apiError(err));
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, id, years.length]);

  // next voucher number for fund + year (new vouchers only)
  useEffect(() => {
    if (editing || !v.fundId || !v.financialYearId) return;
    api.options({ financialYearId: v.financialYearId, fundId: v.fundId }).then((o) => set('voucherNo', s(o.nextNo))).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, v.fundId, v.financialYearId]);

  // cheque numbers already used in the chosen book
  useEffect(() => {
    if (!v.chequeBookId) {
      setUsedCheques([]);
      return;
    }
    api.usedCheques(v.chequeBookId).then(setUsedCheques).catch(() => setUsedCheques([]));
  }, [api, v.chequeBookId]);

  // live totals from the server (the client never computes money)
  const calcBody = useCallback(() => Object.fromEntries(NUMERIC.map((k) => [k, v[k] === '' ? (k === 'rate' || k === 'quantity' || k === 'paidAmount' ? null : 0) : Number(v[k])])), [v]);
  const calcKey = JSON.stringify(calcBody());
  const reqRef = useRef(0);
  useEffect(() => {
    const t = setTimeout(async () => {
      const my = ++reqRef.current;
      setCalcBusy(true);
      try {
        const c = await api.calc(JSON.parse(calcKey));
        if (my === reqRef.current) setCalc(c);
      } catch {
        /* preview only */
      } finally {
        if (my === reqRef.current) setCalcBusy(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [api, calcKey]);

  const save = async () => {
    if (!form.validate()) return;
    const body = {
      ...v,
      supplierId: payeeMode === 'supplier' ? v.supplierId || null : null,
      payeeName: payeeMode === 'name' ? v.payeeName : null,
      itemName: v.itemId ? opts.items.find((i) => String(i.value) === v.itemId)?.label || null : v.itemName || null,
      voucherNo: v.voucherNo || null,
      chequeNo: v.chequeNo || null,
    };
    const done = await form.submit(() => (editing ? api.update(id, body) : api.create(body)));
    if (done) {
      notifySuccess(editing ? 'प्रमाणक अद्ययावत केले' : 'प्रमाणक नोंदवले');
      navigate('/gp/n12/vouchers');
    }
  };

  if (!can(MODULE, editing ? 'edit' : 'create')) return <EmptyState title="परवानगी नाही" />;
  if (loadErr) return <EmptyState icon={AlertTriangle} title="माहिती मिळाली नाही" description={loadErr.message} action={<Link to="/gp/n12/vouchers" className="text-sm font-medium text-ad-primary">यादीकडे परत जा</Link>} />;
  if (!opts) return <div className="flex h-64 items-center justify-center text-slate-400" role="status"><Loader2 className="size-6 animate-spin" aria-hidden="true" /></div>;

  const chequeBooks = opts.chequeBooks.filter((c) => !v.bankId || String(c.bankId) === v.bankId);
  const book = opts.chequeBooks.find((c) => String(c.value) === v.chequeBookId);
  const chequeOptions = book ? Array.from({ length: book.lastNo - book.firstNo + 1 }, (_, i) => book.firstNo + i).filter((x) => !usedCheques.includes(x) || String(x) === v.chequeNo).map((x) => ({ value: String(x), label: String(x) })) : [];
  const remaining = n(v.budgetProvision) - n(v.previousExpense);
  const c = calc;

  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="flex flex-col gap-5 pb-24">
      <div className="flex items-center gap-3">
        <Link to="/gp/n12/vouchers" aria-label="मागे जा" className="inline-flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"><ArrowLeft className="size-4" aria-hidden="true" /></Link>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{editing ? `प्रमाणक क्र. ${v.voucherNo} — बदल` : 'नवीन खर्चाचे प्रमाणक'}</h1>
          <p className="text-sm text-slate-500">नमुना क्रमांक १२ · आकस्मित खर्चाचे प्रमाणक</p>
        </div>
      </div>

      <Section title="प्रमाणक माहिती">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <FormField id="v-fy" label="आर्थिक वर्ष" required error={form.errors.financialYearId}><Select id="v-fy" options={years} value={v.financialYearId} error={form.errors.financialYearId} isClearable={false} isDisabled={editing} onChange={sel('financialYearId')} /></FormField>
          <FormField id="v-fund" label="फंडाचे नाव" required error={form.errors.fundId}><Select id="v-fund" options={funds} value={v.fundId} error={form.errors.fundId} isClearable={false} isDisabled={editing} onChange={sel('fundId')} /></FormField>
          <FormField id="v-no" label="व्हा. क्र." required error={form.errors.voucherNo} hint={editing ? undefined : 'फंड / वर्षानुसार पुढील क्रमांक'}><Input id="v-no" inputMode="numeric" value={v.voucherNo} error={form.errors.voucherNo} onChange={(e) => set('voucherNo', e.target.value.replace(/\D/g, ''))} /></FormField>
          <FormField id="v-date" label="खर्च दिनांक" required error={form.errors.expenseDate}><Input id="v-date" type="date" max={today()} value={v.expenseDate} error={form.errors.expenseDate} onChange={(e) => set('expenseDate', e.target.value)} /></FormField>
          <FormField id="v-payee" label="कोणास अदा केले" required error={form.errors.supplierId || form.errors.payeeName} className="lg:col-span-2">
            <div className="flex gap-2">
              {payeeMode === 'supplier' ? (
                <Select id="v-payee" className="min-w-0 flex-1" options={opts.suppliers} value={v.supplierId} error={form.errors.supplierId} isClearable={false} placeholder="पुरवठादार निवडा…" onChange={sel('supplierId')} />
              ) : (
                <Input id="v-payee" className="flex-1" value={v.payeeName} error={form.errors.payeeName} maxLength={150} placeholder="नाव लिहा" onChange={(e) => set('payeeName', e.target.value)} />
              )}
              {can('legacy-97', 'create') && <IconButton icon={UserPlus} label="नवीन पुरवठादार" tone="brand" className="mt-1" onClick={() => setQuick(true)} />}
            </div>
            <button type="button" className="mt-1 self-start text-xs font-medium text-ad-primary" onClick={() => setPayeeMode((m) => (m === 'supplier' ? 'name' : 'supplier'))}>
              {payeeMode === 'supplier' ? 'यादीत नाही — नाव लिहा' : 'पुरवठादार यादीतून निवडा'}
            </button>
          </FormField>
          <FormField id="v-acc" label="खाते नाव" required error={form.errors.accountId} className="lg:col-span-2" hint={accounts.length ? undefined : 'खर्च प्रकारचे उप लेखाशीर्ष प्रशासन पॅनेलमध्ये नोंदवलेले नाही'}><Select id="v-acc" options={accounts} value={v.accountId} error={form.errors.accountId} isClearable={false} onChange={sel('accountId')} /></FormField>
          <FormField id="v-type" label="खर्च प्रकार" required><NativeSelect id="v-type" options={opts.expenseTypes} value={v.expenseType} onChange={(e) => set('expenseType', e.target.value)} /></FormField>
          <FormField id="v-purpose" label="कोणत्या कारणासाठी" required error={form.errors.purpose} className="lg:col-span-3"><Input id="v-purpose" value={v.purpose} error={form.errors.purpose} maxLength={255} onChange={(e) => set('purpose', e.target.value)} /></FormField>
          <FormField id="v-res" label="ठराव नंबर"><Input id="v-res" value={v.resolutionNo} maxLength={60} onChange={(e) => set('resolutionNo', e.target.value)} /></FormField>
          <FormField id="v-resd" label="ठराव दिनांक"><Input id="v-resd" type="date" value={v.resolutionDate} onChange={(e) => set('resolutionDate', e.target.value)} /></FormField>
          <FormField id="v-budget" label="अंदाजपत्रकीय तरतूद (₹)"><Input id="v-budget" inputMode="decimal" value={v.budgetProvision} onChange={setNum('budgetProvision')} /></FormField>
          <FormField id="v-prev" label="पूर्वीचा खर्च (₹)" hint={v.budgetProvision ? `शिल्लक तरतूद: ${rs(remaining)}` : undefined}><Input id="v-prev" inputMode="decimal" value={v.previousExpense} onChange={setNum('previousExpense')} /></FormField>
          {v.expenseType === 'guntavnuk' && (
            <>
              <FormField id="v-scheme" label="ठेव योजना क्रमांक"><Input id="v-scheme" value={v.schemeNo} maxLength={60} onChange={(e) => set('schemeNo', e.target.value)} /></FormField>
              <FormField id="v-schemed" label="ठेव योजना दिनांक"><Input id="v-schemed" type="date" value={v.schemeDate} onChange={(e) => set('schemeDate', e.target.value)} /></FormField>
            </>
          )}
        </div>
      </Section>

      <div className="grid gap-5 xl:grid-cols-2">
        <Section title="बिल रक्कम" description="दर × संख्या किंवा मूळ रक्कम थेट भरा; CGST / SGST टक्केवारी मूळ रकमेवर">
          <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <FormField id="v-item" label="वस्तूचे नाव" className="sm:col-span-2"><Select id="v-item" options={opts.items} value={v.itemId} onChange={sel('itemId')} /></FormField>
            <FormField id="v-unit" label="एकक (Unit)"><NativeSelect id="v-unit" placeholder="--निवडा--" options={opts.units} value={v.unit} onChange={(e) => set('unit', e.target.value)} /></FormField>
            <FormField id="v-rate" label="दर (प्रती एकक)"><Input id="v-rate" inputMode="decimal" value={v.rate} onChange={setNum('rate')} /></FormField>
            <FormField id="v-qty" label="संख्या (Qty)" error={form.errors.quantity}><Input id="v-qty" inputMode="decimal" value={v.quantity} error={form.errors.quantity} onChange={setNum('quantity')} /></FormField>
            <FormField id="v-base" label="मूळ रक्कम (₹)" hint={v.rate && v.quantity ? 'दर × संख्या वरून' : undefined}><Input id="v-base" inputMode="decimal" readOnly={Boolean(v.rate && v.quantity)} className={v.rate && v.quantity ? 'bg-slate-50' : ''} value={v.rate && v.quantity ? s(c?.baseAmount ?? '') : v.baseAmount} onChange={setNum('baseAmount')} /></FormField>
          </div>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500"><tr><th className="px-3 py-1.5 font-medium">तपशील</th><th className="px-3 py-1.5 font-medium">%</th><th className="px-3 py-1.5 text-right font-medium">रक्कम</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              <Row label="CGST +" pctField="cgstPct" v={v} set={set} errors={form.errors} computed={c?.cgstAmount} readOnlyAmt />
              <Row label="SGST +" pctField="sgstPct" v={v} set={set} errors={form.errors} computed={c?.sgstAmount} readOnlyAmt />
              <Row label="सुरक्षा ठेव" amtField="securityDeposit" v={v} set={set} errors={form.errors} />
              <Row label="लेबर सेस" amtField="labourCess" v={v} set={set} errors={form.errors} />
              <Row label="विमा" amtField="insurance" v={v} set={set} errors={form.errors} />
              <Row label="रॉयल्टी" amtField="royalty" v={v} set={set} errors={form.errors} />
              <Row label="इतर" amtField="otherCharges" v={v} set={set} errors={form.errors} />
              <Row label="शुल्क" amtField="fees" v={v} set={set} errors={form.errors} />
            </tbody>
            <tfoot className="border-t-2 border-slate-200 font-semibold text-slate-900"><tr><td className="px-3 py-2" colSpan={2}>एकूण बिल रक्कम</td><td className="px-3 py-2 text-right tabular-nums">{rs(c?.billAmount)}</td></tr></tfoot>
          </table>
        </Section>

        <Section title="कपाती करावयाच्या रक्कम" description="टक्केवारी मूळ रकमेवर; रॉयल्टी व इतर थेट रक्कम">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500"><tr><th className="px-3 py-1.5 font-medium">कपात</th><th className="px-3 py-1.5 font-medium">%</th><th className="px-3 py-1.5 text-right font-medium">रक्कम</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              <Row label="GST" pctField="dedGstPct" v={v} set={set} errors={form.errors} computed={c?.dedGst} readOnlyAmt />
              <Row label="आयकर" pctField="dedIncomeTaxPct" v={v} set={set} errors={form.errors} computed={c?.dedIncomeTax} readOnlyAmt />
              <Row label="सुरक्षा ठेव" pctField="dedSecurityPct" v={v} set={set} errors={form.errors} computed={c?.dedSecurity} readOnlyAmt />
              <Row label="लेबर सेस" pctField="dedLabourPct" v={v} set={set} errors={form.errors} computed={c?.dedLabour} readOnlyAmt />
              <Row label="विमा" pctField="dedInsurancePct" v={v} set={set} errors={form.errors} computed={c?.dedInsurance} readOnlyAmt />
              <Row label="रॉयल्टी" amtField="dedRoyalty" v={v} set={set} errors={form.errors} />
              <Row label="इतर" amtField="dedOther" v={v} set={set} errors={form.errors} />
            </tbody>
            <tfoot className="border-t-2 border-slate-200 font-semibold text-slate-900">
              <tr><td className="px-3 py-2" colSpan={2}>एकूण कपाती</td><td className="px-3 py-2 text-right tabular-nums">{rs(c?.totalDeductions)}</td></tr>
              <tr><td className="px-3 py-2" colSpan={2}>शिल्लक देय रक्कम</td><td className="px-3 py-2 text-right tabular-nums">{rs(c?.payableAmount)}</td></tr>
              <tr>
                <td className="px-3 py-2" colSpan={2}>अदा करावयाची रक्कम <span className="font-normal text-slate-500">(रिकामे = देय रक्कम)</span></td>
                <td className="px-3 py-2 text-right"><Input aria-label="अदा करावयाची रक्कम" inputMode="decimal" className="h-9 w-32 text-right" placeholder={s(c?.payableAmount ?? '')} value={v.paidAmount} error={form.errors.paidAmount} onChange={setNum('paidAmount')} /></td>
              </tr>
            </tfoot>
          </table>
        </Section>
      </div>

      <Section title="अदा प्रकार" description="रोख, चेक, NEFT किंवा RTGS">
        <div className="mb-4 flex flex-wrap gap-2" role="radiogroup" aria-label="अदा प्रकार">
          {MODES.map((m) => (
            <label key={m.value} className={cn('cursor-pointer rounded-lg border px-3.5 py-2 text-sm font-medium', v.paymentMode === m.value ? 'border-ad-primary bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-600 hover:border-slate-300')}>
              <input type="radio" name="v-mode" className="sr-only" checked={v.paymentMode === m.value} onChange={() => set('paymentMode', m.value)} />
              {m.label}
            </label>
          ))}
        </div>
        {v.paymentMode !== 'cash' && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <FormField id="v-bank" label="बँकेचे नाव" required error={form.errors.bankId} className="lg:col-span-2"><Select id="v-bank" options={opts.banks} value={v.bankId} error={form.errors.bankId} isClearable={false} placeholder={opts.banks.length ? undefined : 'बँक माहिती नोंदवलेली नाही'} onChange={(x) => { sel('bankId')(x); set('chequeBookId', ''); set('chequeNo', ''); }} /></FormField>
            <FormField id="v-pdate" label="दिनांक" required error={form.errors.paymentDate}><Input id="v-pdate" type="date" value={v.paymentDate} error={form.errors.paymentDate} onChange={(e) => set('paymentDate', e.target.value)} /></FormField>
            {v.paymentMode === 'cheque' ? (
              <>
                <FormField id="v-cb" label="चेक बुक नंबर" required error={form.errors.chequeBookId}><Select id="v-cb" options={chequeBooks} value={v.chequeBookId} error={form.errors.chequeBookId} isClearable={false} placeholder={chequeBooks.length ? undefined : 'या बँकेचे चेकबुक नाही'} onChange={(x) => { sel('chequeBookId')(x); set('chequeNo', ''); }} /></FormField>
                <FormField id="v-chq" label="चेक नंबर" required error={form.errors.chequeNo} hint={book ? `${chequeOptions.length} चेक शिल्लक` : undefined}><Select id="v-chq" options={chequeOptions} value={v.chequeNo} error={form.errors.chequeNo} isClearable={false} onChange={sel('chequeNo')} /></FormField>
              </>
            ) : (
              <>
                <FormField id="v-ref1" label="NEFT / RTGS REF 1" required error={form.errors.ref1}><Input id="v-ref1" value={v.ref1} error={form.errors.ref1} maxLength={60} onChange={(e) => set('ref1', e.target.value)} /></FormField>
                <FormField id="v-ref2" label="REF 2"><Input id="v-ref2" value={v.ref2} maxLength={60} onChange={(e) => set('ref2', e.target.value)} /></FormField>
              </>
            )}
          </div>
        )}
      </Section>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-slate-200 bg-white/95 backdrop-blur lg:pl-[var(--sidebar-w)]">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <p className="flex items-center gap-2 text-sm text-slate-600">
            <Calculator className="size-4 text-ad-primary" aria-hidden="true" />
            बिल <b className="text-slate-900">{rs(c?.billAmount)}</b> − कपाती <b className="text-slate-900">{rs(c?.totalDeductions)}</b> = अदा <b className="text-slate-900">{rs(c?.paidAmount)}</b>
            {calcBusy && <Loader2 className="size-3.5 animate-spin text-slate-400" aria-hidden="true" />}
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => navigate('/gp/n12/vouchers')}>रद्द करा</Button>
            <Button type="submit" loading={form.saving}>साठवा</Button>
          </div>
        </div>
      </div>

      <QuickSupplier open={quick} onClose={() => setQuick(false)} gpId={gp.id} onCreated={(p) => { setOpts((o) => ({ ...o, suppliers: [...o.suppliers, { value: p.id, label: p.mobile ? `${p.name} (${p.mobile})` : p.name }] })); setPayeeMode('supplier'); set('supplierId', String(p.id)); setQuick(false); }} />
    </form>
  );
}

export default function N12VoucherFormPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
