import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, Printer, ReceiptIndianRupee } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import { mastersApi } from '../../../api/masters';
import { apiError } from '../../../api/client';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Button, Card, EmptyState, FormField, Input, Select } from '../../../components/ui';
import cn from '../../../components/ui/cn';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { n11ReceiptHtml, printDocument, rs, useFinancialYears } from '../../../utils/egramPrint';
import { receiptNoHint } from '../../../utils/receiptNo';

const MODULE = 'legacy-44';
const MODES = [
  { value: 'cash', label: 'रोख' },
  { value: 'cheque', label: 'चेक' },
  { value: 'neft', label: 'NEFT' },
  { value: 'rtgs', label: 'RTGS' },
  { value: 'card', label: 'बँकेत परस्पर जमा' },
];
const today = () => new Date().toISOString().slice(0, 10);
const dec = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
const n = (v) => Number(v) || 0;

/** किरकोळ मागणी वसूल — नमुना ११ collection receipt (नमुना ७ receipt books). */
function Screen() {
  const { can } = useAuth();
  const { gp } = useGp();
  const navigate = useNavigate();
  const api = useMemo(() => egramApi.n11(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [fy, setFy] = useState('');
  const [payable, setPayable] = useState([]);
  const [books, setBooks] = useState([]);
  const [banks, setBanks] = useState([]);
  const [funds, setFunds] = useState([]);
  const [demand, setDemand] = useState(null);
  const [v, setV] = useState({ demandId: '', bookId: '', receiptNo: '', receiptDate: today(), fundId: '', oldPaid: '', currentPaid: '', paymentMode: 'cash', bankId: '', draweeBank: '', chequeNo: '', chequeDate: '', ref1: '', ref2: '' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(null);

  useEffect(() => {
    const cur = years.find((y) => y.isCurrent) || years[0];
    if (cur && !fy) setFy(String(cur.value));
  }, [years, fy]);
  useEffect(() => {
    if (!fy) return;
    api.payable(fy).then(setPayable).catch(showApiError);
    api.books().then(setBooks).catch(() => setBooks([]));
    egramApi.master(gp.id, 'banks').options().then((l) => setBanks(l.map((b) => ({ value: b.id, label: b.label })))).catch(() => {});
    mastersApi.options('fund-name').then((l) => setFunds(l.map((x) => ({ value: x.id, label: x.name })))).catch(() => {});
  }, [api, gp.id, fy]);
  useEffect(() => {
    const b = books.find((x) => String(x.value) === v.bookId);
    if (b) setV((x) => ({ ...x, receiptNo: b.nextNo ? String(b.nextNo) : '' }));
  }, [v.bookId, books]);
  useEffect(() => {
    if (!v.demandId) {
      setDemand(null);
      return;
    }
    api
      .get(v.demandId)
      .then((d) => {
        setDemand(d);
        setV((x) => ({ ...x, oldPaid: d.pendingOld ? String(d.pendingOld) : '', currentPaid: d.pendingCurrent ? String(d.pendingCurrent) : '' }));
      })
      .catch(showApiError);
  }, [api, v.demandId]);

  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const amount = n(v.oldPaid) + n(v.currentPaid);
  const book = books.find((x) => String(x.value) === v.bookId);

  const save = async () => {
    setErrors({});
    setSaving(true);
    try {
      const r = await api.createReceipt({
        demandId: Number(v.demandId), bookId: Number(v.bookId), receiptNo: Number(v.receiptNo), receiptDate: v.receiptDate, fundId: v.fundId || null,
        oldPaid: n(v.oldPaid), currentPaid: n(v.currentPaid), paymentMode: v.paymentMode, bankId: v.bankId || null, draweeBank: v.draweeBank || null,
        chequeNo: v.chequeNo || null, chequeDate: v.chequeDate || null, ref1: v.ref1 || null, ref2: v.ref2 || null,
      });
      notifySuccess(`पावती क्र. ${r.receiptNo} तयार झाली — ${rs(r.amount)}`);
      setSaved(r);
    } catch (err) {
      const e = apiError(err);
      if (e.details?.length) setErrors(Object.fromEntries(e.details.map((d) => [d.field, d.message])));
      else showApiError(err);
    } finally {
      setSaving(false);
    }
  };
  const reset = () => {
    setSaved(null);
    setDemand(null);
    setV((x) => ({ ...x, demandId: '', oldPaid: '', currentPaid: '', paymentMode: 'cash', bankId: '', draweeBank: '', chequeNo: '', chequeDate: '', ref1: '', ref2: '' }));
    api.payable(fy).then(setPayable).catch(() => {});
    api.books().then(setBooks).catch(() => {});
  };

  if (!can(MODULE, 'create')) return <EmptyState title="परवानगी नाही" description="You do not have permission to collect." />;
  if (saved) {
    return (
      <>
        <PageHeader title="किरकोळ मागणी वसूल" subtitle="नमुना क्रमांक ११" />
        <Card className="mx-auto max-w-xl p-8 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600"><ReceiptIndianRupee className="size-6" aria-hidden="true" /></span>
          <h2 className="mt-3 text-lg font-semibold text-slate-900">पावती क्र. {saved.bookNo}/{saved.receiptNo} तयार झाली</h2>
          <p className="mt-1 text-sm text-slate-600">{saved.name} · {saved.type} · <b>{rs(saved.amount)}</b> ({saved.paymentModeLabel})</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button icon={Printer} onClick={() => { try { printDocument(`पावती ${saved.receiptNo}`, n11ReceiptHtml(gp, saved)); } catch (e) { showApiError(e); } }}>पावती छापा</Button>
            <Button variant="secondary" onClick={reset}>पुढील वसुली</Button>
            <Button variant="secondary" onClick={() => navigate('/gp/n11/receipts')}>पावती यादी</Button>
          </div>
        </Card>
      </>
    );
  }

  const bankRequired = v.paymentMode !== 'cash';
  return (
    <>
      <PageHeader title="किरकोळ मागणी वसूल" subtitle="नमुना क्रमांक ११" description="किरकोळ मागणीवर रक्कम वसूल करून पावती तयार करा" />
      {books.length === 0 && (
        <div role="alert" className="mb-5 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>नमुना ७ (सामान्य पावती) चे पावती पुस्तक नोंदवलेले नाही. आधी <Link to="/gp/n8/receipt-books" className="font-semibold underline">पावती बुक नोंदणी</Link> करा.</p>
        </div>
      )}
      <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-5">
          <Card className="p-5">
            <h2 className="mb-4 text-base font-semibold text-slate-900">मागणी व पावती</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <FormField id="k-fy" label="आर्थिक वर्ष" required>
                <Select id="k-fy" options={years} value={fy} isClearable={false} onChange={(x) => { setFy(String(x)); setV((s) => ({ ...s, demandId: '' })); }} />
              </FormField>
              <FormField id="k-demand" label="मागणी क्रमांक / नाव" required error={errors.demandId} className="lg:col-span-2">
                <Select id="k-demand" options={payable} value={v.demandId} error={errors.demandId} isClearable={false} placeholder={payable.length ? 'शोधा…' : 'बाकी असलेली मागणी नाही'} onChange={(x) => setV((s) => ({ ...s, demandId: String(x) }))} />
              </FormField>
              {demand && (
                <>
                  <FormField id="k-type" label="मागणीचे स्वरूप"><Input id="k-type" readOnly value={demand.type} className="bg-slate-50" /></FormField>
                  <FormField id="k-village" label="गावाचे नाव"><Input id="k-village" readOnly value={demand.village || gp.nameMr || gp.nameEn} className="bg-slate-50" /></FormField>
                  <FormField id="k-fund" label="खाते नाव (फंड)">
                    <Select id="k-fund" options={funds} value={v.fundId} onChange={(x) => setV((s) => ({ ...s, fundId: x ? String(x) : '' }))} />
                  </FormField>
                </>
              )}
              <FormField id="k-date" label="वसूल दिनांक" required error={errors.receiptDate}><Input id="k-date" type="date" value={v.receiptDate} max={today()} error={errors.receiptDate} onChange={set('receiptDate')} /></FormField>
              <FormField id="k-book" label="पावती पुस्तक क्रमांक" required error={errors.bookId}>
                <Select id="k-book" options={books.map((b) => ({ ...b, label: b.full ? `${b.label} — संपले` : b.label }))} value={v.bookId} error={errors.bookId} isClearable={false} onChange={(x) => setV((s) => ({ ...s, bookId: String(x) }))} />
              </FormField>
              <FormField id="k-no" label="पावती नंबर" required error={errors.receiptNo} hint={receiptNoHint(book, v.receiptNo)}>
                <Input id="k-no" inputMode="numeric" value={v.receiptNo} error={errors.receiptNo} onChange={(e) => setV((s) => ({ ...s, receiptNo: e.target.value.replace(/\D/g, '') }))} />
              </FormField>
            </div>
          </Card>

          {demand && (
            <Card className="p-5">
              <h2 className="mb-4 text-base font-semibold text-slate-900">वसूल रक्कम</h2>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="bg-slate-50 text-left text-xs text-slate-500">
                    <tr><th className="px-3 py-2 font-medium">कर</th><th className="px-3 py-2 text-right font-medium">मागणी</th><th className="px-3 py-2 text-right font-medium">आधी वसूल</th><th className="px-3 py-2 text-right font-medium">बाकी</th><th className="px-3 py-2 font-medium">आता वसूल</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {[
                      ['मागील', demand.old, demand.collectedOld, demand.pendingOld, 'oldPaid'],
                      ['चालू', demand.current, demand.collectedCurrent, demand.pendingCurrent, 'currentPaid'],
                    ].map(([l, d, c, p, k]) => (
                      <tr key={k}>
                        <td className="px-3 py-2 font-medium text-slate-800">{l}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{rs(d)}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-emerald-700">{rs(c)}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{rs(p)}</td>
                        <td className="px-3 py-2"><Input aria-label={`${l} वसूल`} inputMode="decimal" className="h-9" value={v[k]} error={errors[k]} disabled={!p} onChange={(e) => setV((s) => ({ ...s, [k]: dec(e.target.value) }))} />{errors[k] && <p className="mt-1 text-xs text-rose-600">{errors[k]}</p>}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-900">
                    <tr><td className="px-3 py-2.5">एकूण</td><td className="px-3 py-2.5 text-right tabular-nums">{rs(demand.total)}</td><td className="px-3 py-2.5 text-right tabular-nums">{rs(demand.collected)}</td><td className="px-3 py-2.5 text-right tabular-nums">{rs(demand.pending)}</td><td className="px-3 py-2.5 tabular-nums">{rs(amount)}</td></tr>
                  </tfoot>
                </table>
              </div>
              {errors.amount && <p className="mt-2 text-sm text-rose-600">{errors.amount}</p>}
            </Card>
          )}

          {demand && (
            <Card className="p-5">
              <h2 className="mb-4 text-base font-semibold text-slate-900">वसूल पध्दत</h2>
              <div className="mb-4 flex flex-wrap gap-2" role="radiogroup" aria-label="वसूल प्रकार">
                {MODES.map((m) => (
                  <label key={m.value} className={cn('cursor-pointer rounded-lg border px-3.5 py-2 text-sm font-medium', v.paymentMode === m.value ? 'border-ad-primary bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-600 hover:border-slate-300')}>
                    <input type="radio" name="paymentMode" className="sr-only" checked={v.paymentMode === m.value} onChange={() => setV((s) => ({ ...s, paymentMode: m.value }))} />
                    {m.label}
                  </label>
                ))}
              </div>
              {bankRequired && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField id="k-bank" label="चेक / रक्कम जमा बँकेचे नाव" required error={errors.bankId}>
                    <Select id="k-bank" options={banks} value={v.bankId} error={errors.bankId} isClearable={false} placeholder={banks.length ? undefined : 'बँक माहिती नोंदवलेली नाही'} onChange={(x) => setV((s) => ({ ...s, bankId: String(x) }))} />
                  </FormField>
                  {v.paymentMode === 'cheque' ? (
                    <>
                      <FormField id="k-drawee" label="बँकेचे नाव (खातेदार)" required error={errors.draweeBank}><Input id="k-drawee" value={v.draweeBank} error={errors.draweeBank} maxLength={150} onChange={set('draweeBank')} /></FormField>
                      <FormField id="k-chq" label="चेक नं" required error={errors.chequeNo}><Input id="k-chq" inputMode="numeric" maxLength={6} value={v.chequeNo} error={errors.chequeNo} onChange={(e) => setV((s) => ({ ...s, chequeNo: e.target.value.replace(/\D/g, '') }))} /></FormField>
                      <FormField id="k-chqd" label="चेक दिनांक" required error={errors.chequeDate}><Input id="k-chqd" type="date" value={v.chequeDate} error={errors.chequeDate} onChange={set('chequeDate')} /></FormField>
                    </>
                  ) : (
                    <>
                      <FormField id="k-ref1" label="NEFT / RTGS व्यवहार क्र." required error={errors.ref1}><Input id="k-ref1" value={v.ref1} error={errors.ref1} maxLength={60} onChange={set('ref1')} /></FormField>
                      <FormField id="k-ref2" label="From A/C"><Input id="k-ref2" value={v.ref2} maxLength={60} onChange={set('ref2')} /></FormField>
                    </>
                  )}
                </div>
              )}
            </Card>
          )}
        </div>
        <aside className="xl:sticky xl:top-20 xl:self-start">
          <Card className="p-5">
            <h2 className="text-sm font-semibold text-slate-900">पावती सारांश</h2>
            {!demand ? (
              <p className="py-6 text-center text-sm text-slate-500">मागणी निवडल्यावर बाकी रक्कम येथे दिसेल.</p>
            ) : (
              <dl className="mt-3 flex flex-col divide-y divide-slate-200 text-sm">
                <div className="flex justify-between py-2"><dt className="text-slate-600">{demand.name}</dt><dd className="text-xs text-slate-500">{demand.type}</dd></div>
                <div className="flex justify-between py-2"><dt className="text-slate-600">एकूण मागणी</dt><dd className="tabular-nums">{rs(demand.total)}</dd></div>
                <div className="flex justify-between py-2"><dt className="text-slate-600">बाकी</dt><dd className="font-medium tabular-nums">{rs(demand.pending)}</dd></div>
                <div className="flex justify-between pt-3"><dt className="font-semibold text-slate-900">जमा रक्कम</dt><dd className="text-xl font-bold tabular-nums text-slate-900">{rs(amount)}</dd></div>
                <div className="flex justify-between pt-2 text-xs"><dt className="text-slate-500">वसुलीनंतर बाकी</dt><dd className="tabular-nums">{rs(Math.max(0, demand.pending - amount))}</dd></div>
              </dl>
            )}
            <Button className="mt-5 w-full" size="lg" loading={saving} disabled={!demand || amount <= 0 || !v.bookId || !v.receiptNo} onClick={save}>पावती तयार करा</Button>
          </Card>
        </aside>
      </div>
    </>
  );
}

export default function N11CollectPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
