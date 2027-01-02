import { useEffect, useMemo, useState } from 'react';
import { Ban, Plus, Printer } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import { mastersApi } from '../../../api/masters';
import { apiError } from '../../../api/client';
import PageHeader from '../../../components/layout/PageHeader';
import DataTable from '../../../components/DataTable';
import DetailList from '../../../components/DetailList';
import RequireGp from '../../../components/egram/RequireGp';
import { Badge, Button, Drawer, FormField, IconButton, Input, Modal, NativeSelect, Select, Textarea } from '../../../components/ui';
import cn from '../../../components/ui/cn';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { dmy, n7ReceiptHtml, printDocument, rs, useFinancialYears } from '../../../utils/egramPrint';
import { receiptNoHint } from '../../../utils/receiptNo';

const MODULE = 'legacy-13';
const FORM_ID = 'n7-form';
const today = () => new Date().toISOString().slice(0, 10);
const dec = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
const JAMA = [
  { value: 'other', label: 'इतर' },
  { value: 'deposit', label: 'अनामत जमा' },
  { value: 'loan', label: 'कर्ज' },
];
const MODES = [
  { value: 'cash', label: 'रोख' },
  { value: 'cheque', label: 'चेक' },
  { value: 'neft', label: 'NEFT' },
  { value: 'rtgs', label: 'RTGS' },
  { value: 'card', label: 'बँकेत परस्पर जमा' },
];
const STATES = [
  { value: 'valid', label: 'वैध पावत्या' },
  { value: 'cancelled', label: 'रद्द पावत्या' },
  { value: 'all', label: 'सर्व' },
];
const EMPTY = { fundId: '', accountId: '', bookId: '', receiptNo: '', receiptDate: today(), jamaType: 'other', payerName: '', amount: '', paymentMode: 'cash', bankId: '', draweeBank: '', chequeNo: '', chequeDate: '', ref1: '', ref2: '', remarks: '' };

/** नमुना क्र ७ जमा पावती — general receipts: list, new receipt, print, cancel. */
function Screen() {
  const { can } = useAuth();
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n7(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [f, setF] = useState({ financialYearId: '', fundId: '', bookId: '', state: 'all' }); // cancelled entries are listed too (marked); the स्थिती filter narrows it
  const [allBooks, setAllBooks] = useState([]);
  const [funds, setFunds] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [banks, setBanks] = useState([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [viewing, setViewing] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  // no year is pre-selected: the list opens on every year, so books of every year are loaded and labelled with it
  useEffect(() => {
    api.books().then(setAllBooks).catch(() => setAllBooks([]));
  }, [api]);
  const books = useMemo(() => {
    if (f.financialYearId) return allBooks.filter((b) => String(b.financialYearId) === f.financialYearId);
    const yearOf = Object.fromEntries(years.map((y) => [y.value, y.label]));
    return allBooks.map((b) => (yearOf[b.financialYearId] ? { ...b, label: `${b.label} · ${yearOf[b.financialYearId]}` } : b));
  }, [allBooks, years, f.financialYearId]);
  useEffect(() => {
    mastersApi.options('fund-name').then((l) => setFunds(l.map((x) => ({ value: x.id, label: x.name })))).catch(() => {});
    mastersApi.options('up-lekhashirsh', { transactionType: 'jama' }).then((l) => setAccounts(l.map((x) => ({ value: x.id, label: x.accountHeadNo ? `${x.name} (${x.accountHeadNo})` : x.name })))).catch(() => {});
    egramApi.master(gp.id, 'banks').options().then((l) => setBanks(l.map((b) => ({ value: b.id, label: b.label })))).catch(() => {});
  }, [gp.id]);
  useEffect(() => {
    const b = books.find((x) => String(x.value) === v.bookId);
    if (b && open) setV((x) => ({ ...x, receiptNo: b.nextNo ? String(b.nextNo) : '' }));
  }, [v.bookId, books, open]);

  const openAdd = () => {
    setErrors({});
    // a receipt belongs to its book's year, so only a book of the chosen (or current) year is pre-selected
    const year = f.financialYearId || String(years.find((y) => y.isCurrent)?.value ?? '');
    const b = books.find((x) => !x.full && String(x.financialYearId) === year);
    setV({ ...EMPTY, bookId: b ? String(b.value) : '', fundId: funds.length === 1 ? String(funds[0].value) : '' });
    setOpen(true);
  };
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const sel = (k) => (x) => setV((s) => ({ ...s, [k]: x === '' || x === null || x === undefined ? '' : String(x) }));

  const save = async () => {
    setErrors({});
    setSaving(true);
    try {
      const r = await api.create({
        fundId: Number(v.fundId), accountId: Number(v.accountId), bookId: Number(v.bookId), receiptNo: Number(v.receiptNo), receiptDate: v.receiptDate, jamaType: v.jamaType,
        payerName: v.payerName.trim(), amount: Number(v.amount), paymentMode: v.paymentMode, bankId: v.bankId || null, draweeBank: v.draweeBank || null,
        chequeNo: v.chequeNo || null, chequeDate: v.chequeDate || null, ref1: v.ref1 || null, ref2: v.ref2 || null, remarks: v.remarks || null,
      });
      notifySuccess(`पावती क्र. ${r.receiptNo} तयार झाली — ${rs(r.amount)}`);
      setOpen(false);
      setReloadKey((k) => k + 1);
      api.books().then(setAllBooks).catch(() => {});
      setViewing(r);
    } catch (err) {
      const e = apiError(err);
      if (e.details?.length) setErrors(Object.fromEntries(e.details.map((d) => [d.field, d.message])));
      else showApiError(err);
    } finally {
      setSaving(false);
    }
  };
  const print = (r) => {
    try {
      printDocument(`पावती ${r.receiptNo}`, n7ReceiptHtml(gp, r));
    } catch (e) {
      showApiError(e);
    }
  };
  const cancel = async () => {
    setBusy(true);
    try {
      await api.cancel(cancelling.id, reason.trim());
      notifySuccess('पावती रद्द केली');
      setCancelling(null);
      setReason('');
      setReloadKey((k) => k + 1);
    } catch (err) {
      showApiError(err);
    } finally {
      setBusy(false);
    }
  };

  const columns = [
    { header: 'अ.क्र.', serial: true, className: 'w-14' },
    { header: 'बुक / पावती क्र.', key: 'receiptNo', sortKey: 'receiptNo', render: (r) => <b className="text-slate-900">{r.bookNo} / {r.receiptNo}</b>, excel: (r) => `${r.bookNo}/${r.receiptNo}` },
    { header: 'जमा दिनांक', key: 'receiptDate', sortKey: 'receiptDate', render: (r) => dmy(r.receiptDate) },
    { header: 'जमा करणाऱ्याचे नाव', key: 'payerName', sortKey: 'payerName', render: (r) => <span className="font-medium text-slate-900">{r.payerName}</span> },
    { header: 'फंडाचे नाव', key: 'fund', sortKey: 'fund' },
    { header: 'खाते नाव', key: 'account' },
    { header: 'जमा प्रकार', key: 'jamaTypeLabel' },
    { header: 'जमा रक्कम', key: 'amount', sortKey: 'amount', align: 'right', render: (r) => <b className="tabular-nums">{rs(r.amount)}</b>, excel: (r) => r.amount },
    { header: 'वसूल प्रकार', key: 'paymentModeLabel', render: (r) => (r.chequeNo ? `${r.paymentModeLabel} · ${r.chequeNo}` : r.paymentModeLabel) },
    { header: 'स्थिती', render: (r) => (r.isCancelled ? <Badge tone="danger">रद्द</Badge> : <Badge tone="success">वैध</Badge>), excel: (r) => (r.isCancelled ? 'रद्द' : 'वैध') },
    {
      header: 'कृती',
      export: false,
      align: 'right',
      render: (r) => (
        <div className="flex justify-end gap-0.5">
          <IconButton icon={Printer} label="पावती छापा" tone="brand" onClick={() => print(r)} />
          <IconButton icon={Plus} label="तपशील" tone="brand" onClick={() => setViewing(r)} />
          {!r.isCancelled && can('legacy-16', 'edit') && <IconButton icon={Ban} label="पावती रद्द करा" tone="danger" onClick={() => setCancelling(r)} />}
        </div>
      ),
    },
  ];
  const setFilter = (k) => (x) => setF((o) => ({ ...o, [k]: x ? String(x) : '' }));
  const bankRequired = v.paymentMode !== 'cash';

  return (
    <>
      <PageHeader title="नमुना क्र ७ जमा पावती" subtitle="सामान्य पावती" description="फंड व खात्यानुसार जमा झालेल्या रकमेच्या पावत्या" actions={can(MODULE, 'create') && <Button icon={Plus} onClick={openAdd}>नवीन पावती</Button>} />
      {(
        <DataTable
          columns={columns}
          fetcher={api.list}
          params={f}
          reloadKey={reloadKey}
          excelName="नमुना ७ जमा पावती"
          caption="General receipts"
          searchPlaceholder="नाव, पावती नं., खाते…"
          emptyTitle="पावत्या नाहीत"
          emptyAction={can(MODULE, 'create') && <Button icon={Plus} variant="secondary" onClick={openAdd}>नवीन पावती</Button>}
          filters={
            <>
              <Select className="w-full sm:w-36" aria-label="आर्थिक वर्ष" options={years} value={f.financialYearId} placeholder="सर्व वर्षे" onChange={setFilter('financialYearId')} />
              <Select className="w-full sm:w-48" aria-label="फंड" placeholder="सर्व फंड" options={funds} value={f.fundId} onChange={setFilter('fundId')} />
              <Select className="w-full sm:w-44" aria-label="बुक" placeholder="सर्व बुक" options={books} value={f.bookId} onChange={setFilter('bookId')} />
              <Select className="w-full sm:w-36" aria-label="स्थिती" options={STATES} value={f.state} isClearable={false} onChange={setFilter('state')} />
            </>
          }
        />
      )}

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        width="max-w-2xl"
        title="नवीन जमा पावती"
        description="पावती क्रमांक निवडलेल्या बुकमधून आपोआप येतो"
        footer={
          <>
            <span className="mr-auto text-sm text-slate-600">जमा रक्कम: <b className="text-slate-900">{rs(Number(v.amount) || 0)}</b></span>
            <Button variant="secondary" onClick={() => setOpen(false)}>रद्द करा</Button>
            <Button type="submit" form={FORM_ID} loading={saving}>साठवा</Button>
          </>
        }
      >
        <form id={FORM_ID} noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="grid gap-5 sm:grid-cols-2">
          <FormField id="n7-fund" label="फंडाचे नाव" required error={errors.fundId}><Select id="n7-fund" options={funds} value={v.fundId} error={errors.fundId} isClearable={false} onChange={sel('fundId')} /></FormField>
          <FormField id="n7-date" label="जमा दिनांक" required error={errors.receiptDate}><Input id="n7-date" type="date" max={today()} value={v.receiptDate} error={errors.receiptDate} onChange={set('receiptDate')} /></FormField>
          <FormField id="n7-acc" label="खाते नाव" required error={errors.accountId} className="sm:col-span-2" hint={accounts.length ? undefined : 'जमा प्रकारचे उप लेखाशीर्ष प्रशासन पॅनेलमध्ये नोंदवलेले नाही'}>
            <Select id="n7-acc" options={accounts} value={v.accountId} error={errors.accountId} isClearable={false} onChange={sel('accountId')} />
          </FormField>
          <FormField id="n7-book" label="पा.पु / समान नों. क्रमांक" required error={errors.bookId}>
            <Select id="n7-book" options={books.map((b) => ({ ...b, label: b.full ? `${b.label} — संपले` : b.label }))} value={v.bookId} error={errors.bookId} isClearable={false} placeholder={books.length ? undefined : 'नमुना ७ चे पावती बुक नोंदवलेले नाही'} onChange={sel('bookId')} />
          </FormField>
          <FormField id="n7-no" label="पावती क्रमांक" required error={errors.receiptNo} hint={receiptNoHint(books.find((b) => String(b.value) === v.bookId), v.receiptNo)}><Input id="n7-no" inputMode="numeric" value={v.receiptNo} error={errors.receiptNo} onChange={(e) => setV((s) => ({ ...s, receiptNo: e.target.value.replace(/\D/g, '') }))} /></FormField>
          <FormField id="n7-jama" label="जमा प्रकार" required><NativeSelect id="n7-jama" options={JAMA} value={v.jamaType} onChange={set('jamaType')} /></FormField>
          <FormField id="n7-payer" label="जमा करणाऱ्याचे नाव" required error={errors.payerName}><Input id="n7-payer" value={v.payerName} error={errors.payerName} maxLength={150} onChange={set('payerName')} /></FormField>
          <FormField id="n7-amt" label="जमा रक्कम (₹)" required error={errors.amount}><Input id="n7-amt" inputMode="decimal" value={v.amount} error={errors.amount} onChange={(e) => setV((s) => ({ ...s, amount: dec(e.target.value) }))} /></FormField>
          <FormField id="n7-rem" label="शेरा"><Input id="n7-rem" value={v.remarks} maxLength={255} onChange={set('remarks')} /></FormField>
          <div className="sm:col-span-2">
            <p className="mb-2 text-sm font-medium text-slate-700">वसूल प्रकार</p>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="वसूल प्रकार">
              {MODES.map((m) => (
                <label key={m.value} className={cn('cursor-pointer rounded-lg border px-3.5 py-2 text-sm font-medium', v.paymentMode === m.value ? 'border-ad-primary bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-600 hover:border-slate-300')}>
                  <input type="radio" name="n7mode" className="sr-only" checked={v.paymentMode === m.value} onChange={() => setV((s) => ({ ...s, paymentMode: m.value }))} />
                  {m.label}
                </label>
              ))}
            </div>
          </div>
          {bankRequired && (
            <>
              <FormField id="n7-bank" label="चेक / रक्कम जमा बँकेचे नाव" required error={errors.bankId} className="sm:col-span-2">
                <Select id="n7-bank" options={banks} value={v.bankId} error={errors.bankId} isClearable={false} placeholder={banks.length ? undefined : 'बँक माहिती नोंदवलेली नाही'} onChange={sel('bankId')} />
              </FormField>
              {v.paymentMode === 'cheque' ? (
                <>
                  <FormField id="n7-drawee" label="बँकेचे नाव (चेकवरील)" required error={errors.draweeBank}><Input id="n7-drawee" value={v.draweeBank} error={errors.draweeBank} maxLength={150} onChange={set('draweeBank')} /></FormField>
                  <FormField id="n7-chq" label="चेक नं" required error={errors.chequeNo}><Input id="n7-chq" inputMode="numeric" maxLength={6} value={v.chequeNo} error={errors.chequeNo} onChange={(e) => setV((s) => ({ ...s, chequeNo: e.target.value.replace(/\D/g, '') }))} /></FormField>
                  <FormField id="n7-chqd" label="चेक दिनांक" required error={errors.chequeDate}><Input id="n7-chqd" type="date" value={v.chequeDate} error={errors.chequeDate} onChange={set('chequeDate')} /></FormField>
                </>
              ) : (
                <>
                  <FormField id="n7-ref1" label="NEFT / RTGS संदर्भ १" required error={errors.ref1}><Input id="n7-ref1" value={v.ref1} error={errors.ref1} maxLength={60} onChange={set('ref1')} /></FormField>
                  <FormField id="n7-ref2" label="संदर्भ २"><Input id="n7-ref2" value={v.ref2} maxLength={60} onChange={set('ref2')} /></FormField>
                </>
              )}
            </>
          )}
        </form>
      </Drawer>

      <Drawer
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing ? `पावती ${viewing.bookNo} / ${viewing.receiptNo}` : ''}
        description={viewing ? `${viewing.payerName} · ${rs(viewing.amount)}` : ''}
        footer={viewing && <Button icon={Printer} onClick={() => print(viewing)}>पावती छापा</Button>}
      >
        {viewing && (
          <DetailList
            items={[
              { label: 'जमा दिनांक', value: dmy(viewing.receiptDate) },
              { label: 'आर्थिक वर्ष', value: viewing.financialYear },
              { label: 'फंडाचे नाव', value: viewing.fund },
              { label: 'खाते नाव', value: viewing.account },
              { label: 'जमा प्रकार', value: viewing.jamaTypeLabel },
              { label: 'जमा रक्कम', value: <b>{rs(viewing.amount)}</b> },
              { label: 'वसूल प्रकार', value: viewing.paymentModeLabel },
              ...(viewing.bank ? [{ label: 'जमा बँक', value: viewing.bank }] : []),
              ...(viewing.chequeNo ? [{ label: 'चेक', value: `${viewing.chequeNo} · ${dmy(viewing.chequeDate)} · ${viewing.draweeBank}` }] : []),
              ...(viewing.ref1 ? [{ label: 'संदर्भ', value: [viewing.ref1, viewing.ref2].filter(Boolean).join(' / ') }] : []),
              ...(viewing.remarks ? [{ label: 'शेरा', value: viewing.remarks }] : []),
              ...(viewing.isCancelled ? [{ label: 'रद्द', value: `${dmy(viewing.cancelledAt)} — ${viewing.cancelReason}` }] : []),
            ]}
          />
        )}
      </Drawer>

      <Modal
        open={Boolean(cancelling)}
        onClose={() => setCancelling(null)}
        title={cancelling ? `पावती ${cancelling.bookNo} / ${cancelling.receiptNo} रद्द करायची?` : ''}
        description="पावती क्रमांक पुन्हा वापरता येणार नाही."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelling(null)}>नाही</Button>
            <Button variant="danger" loading={busy} disabled={reason.trim().length < 3} onClick={cancel}>पावती रद्द करा</Button>
          </>
        }
      >
        <FormField id="n7-cancel" label="पावती रद्द कारण" required>
          <Textarea id="n7-cancel" data-autofocus rows={3} maxLength={255} value={reason} onChange={(e) => setReason(e.target.value)} />
        </FormField>
      </Modal>
    </>
  );
}

export default function N7ReceiptsPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
