import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, Printer, ReceiptIndianRupee } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import { apiError } from '../../../api/client';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Button, Card, EmptyState, FormField, Input, NativeSelect, Select } from '../../../components/ui';
import cn from '../../../components/ui/cn';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { printDocument, receiptHtml, rs, useFinancialYears } from '../../../utils/egramPrint';
import { receiptNoHint } from '../../../utils/receiptNo';

const MODULE = 'legacy-74';
const MODES = [
  { value: 'cash', label: 'रोख' },
  { value: 'cheque', label: 'चेक' },
  { value: 'neft', label: 'NEFT' },
  { value: 'rtgs', label: 'RTGS' },
  { value: 'card', label: 'परस्पर जमा (कार्ड पेमेंट)' },
];
const today = () => new Date().toISOString().slice(0, 10);
const dec = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
const n = (v) => Number(v) || 0;
const EXTRA = [
  ['penaltyOld', 'दंड (मागील)'],
  ['penaltyCurrent', 'दंड (चालू)'],
  ['noticeFee', 'नोटीस फी'],
];

/**
 * घरपट्टी कर वसुली — नमुना १०.
 * Pick a property with an outstanding demand, choose how much to take (all arrears, all current,
 * everything, or amounts by hand), the receipt book / number and the payment mode; then print.
 */
function Screen() {
  const { can } = useAuth();
  const { gp } = useGp();
  const navigate = useNavigate();
  const api = useMemo(() => egramApi.n10(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [fy, setFy] = useState('');
  const [payable, setPayable] = useState([]);
  const [books, setBooks] = useState([]);
  const [demand, setDemand] = useState(null);
  const [v, setV] = useState({ demandId: '', bookId: '', receiptNo: '', receiptDate: today(), payerName: '', paymentMode: 'cash', bankId: '', draweeBank: '', chequeNo: '', chequeDate: '', ref1: '', ref2: '' });
  const [take, setTake] = useState({}); // {key: {old, current}} + penaltyOld, penaltyCurrent, noticeFee, discount
  const [mode, setMode] = useState('total'); // due | current | total | custom
  const [banks, setBanks] = useState([]);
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
    api.books(fy).then(setBooks).catch(() => setBooks([]));
    egramApi.master(gp.id, 'banks').options().then((l) => setBanks(l.map((b) => ({ value: b.id, label: b.label })))).catch(() => setBanks([]));
  }, [api, gp.id, fy]);

  // book → next receipt number
  useEffect(() => {
    const b = books.find((x) => String(x.value) === v.bookId);
    if (b) setV((x) => ({ ...x, receiptNo: b.nextNo ? String(b.nextNo) : '' }));
  }, [v.bookId, books]);

  // property → demand with outstanding amounts
  useEffect(() => {
    if (!v.demandId) {
      setDemand(null);
      return;
    }
    api
      .demand(v.demandId)
      .then((d) => {
        setDemand(d);
        setV((x) => ({ ...x, payerName: x.payerName || d.owner }));
        setMode('total');
      })
      .catch(showApiError);
  }, [api, v.demandId]);

  // mode → amounts (as the legacy radio buttons did)
  useEffect(() => {
    if (!demand) return;
    if (mode === 'custom') return;
    const pick = (old, cur) => ({ old: mode === 'current' ? '' : String(old || ''), current: mode === 'due' ? '' : String(cur || '') });
    const t = Object.fromEntries(demand.heads.map((h) => [h.key, pick(h.pendingOld, h.pendingCurrent)]));
    t.penaltyOld = mode === 'current' ? '' : String(demand.penaltyOld.pending || '');
    t.penaltyCurrent = mode === 'due' ? '' : String(demand.penaltyCurrent.pending || '');
    t.noticeFee = mode === 'due' ? '' : String(demand.noticeFee.pending || '');
    t.discount = mode === 'due' ? '' : String(demand.discount.pending || '');
    setTake(t);
  }, [mode, demand]);

  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const setAmt = (k, part) => (e) => {
    setMode('custom');
    setTake((t) => (part ? { ...t, [k]: { ...t[k], [part]: dec(e.target.value) } } : { ...t, [k]: dec(e.target.value) }));
  };
  const totalOld = demand ? demand.heads.reduce((s, h) => s + n(take[h.key]?.old), 0) + n(take.penaltyOld) : 0;
  const totalCurrent = demand ? demand.heads.reduce((s, h) => s + n(take[h.key]?.current), 0) + n(take.penaltyCurrent) + n(take.noticeFee) : 0;
  const amount = totalOld + totalCurrent - n(take.discount);
  const book = books.find((x) => String(x.value) === v.bookId);

  const save = async () => {
    setErrors({});
    setSaving(true);
    try {
      const r = await api.create({
        demandId: Number(v.demandId),
        bookId: Number(v.bookId),
        receiptNo: Number(v.receiptNo),
        receiptDate: v.receiptDate,
        payerName: v.payerName.trim(),
        heads: Object.fromEntries(demand.heads.map((h) => [h.key, { old: n(take[h.key]?.old), current: n(take[h.key]?.current) }])),
        penaltyOld: n(take.penaltyOld),
        penaltyCurrent: n(take.penaltyCurrent),
        noticeFee: n(take.noticeFee),
        discount: n(take.discount),
        paymentMode: v.paymentMode,
        bankId: v.bankId || null,
        draweeBank: v.draweeBank || null,
        chequeNo: v.chequeNo || null,
        chequeDate: v.chequeDate || null,
        ref1: v.ref1 || null,
        ref2: v.ref2 || null,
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
    setTake({});
    setV((x) => ({ ...x, demandId: '', payerName: '', paymentMode: 'cash', bankId: '', draweeBank: '', chequeNo: '', chequeDate: '', ref1: '', ref2: '' }));
    api.payable(fy).then(setPayable).catch(() => {});
    api.books(fy).then(setBooks).catch(() => {});
  };

  if (!can(MODULE, 'create')) return <EmptyState title="परवानगी नाही" description="You do not have permission to collect tax." />;

  if (saved) {
    return (
      <>
        <PageHeader title="घरपट्टी कर वसुली" subtitle="नमुना क्रमांक १०" />
        <Card className="mx-auto max-w-xl p-8 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600"><ReceiptIndianRupee className="size-6" aria-hidden="true" /></span>
          <h2 className="mt-3 text-lg font-semibold text-slate-900">पावती क्र. {saved.bookNo}/{saved.receiptNo} तयार झाली</h2>
          <p className="mt-1 text-sm text-slate-600">मालमत्ता क्र. {saved.propertyNo} · {saved.payerName} · <b>{rs(saved.amount)}</b> ({saved.paymentModeLabel})</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button icon={Printer} onClick={() => { try { printDocument(`पावती ${saved.receiptNo}`, receiptHtml(gp, saved)); } catch (e) { showApiError(e); } }}>पावती छापा</Button>
            <Button variant="secondary" onClick={reset}>पुढील वसुली</Button>
            <Button variant="secondary" onClick={() => navigate('/gp/n10/receipts')}>पावती अहवाल</Button>
          </div>
        </Card>
      </>
    );
  }

  const bankRequired = v.paymentMode !== 'cash';
  return (
    <>
      <PageHeader title="घरपट्टी कर वसुली" subtitle="नमुना क्रमांक १०" description="नमुना ९ मधील मागणीवर कर वसूल करून पावती तयार करा" />
      {books.length === 0 && fy && (
        <div role="alert" className="mb-5 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>या वर्षासाठी नमुना १० चे पावती बुक नोंदवलेले नाही. आधी <Link to="/gp/n8/receipt-books" className="font-semibold underline">पावती बुक नोंदणी</Link> करा.</p>
        </div>
      )}
      <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
        <div className="flex flex-col gap-5">
          <Card className="p-5">
            <h2 className="mb-4 text-base font-semibold text-slate-900">मालमत्ता व पावती</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <FormField id="c-fy" label="आर्थिक वर्ष" required>
                <Select id="c-fy" options={years} value={fy} isClearable={false} onChange={(x) => { setFy(String(x)); setV((s) => ({ ...s, demandId: '', bookId: '' })); }} />
              </FormField>
              <FormField id="c-demand" label="मालमत्ता क्रमांक" required error={errors.demandId} className="lg:col-span-2">
                <Select id="c-demand" options={payable} value={v.demandId} error={errors.demandId} isClearable={false} placeholder={payable.length ? 'मि. नं. किंवा नाव शोधा…' : 'बाकी असलेली मालमत्ता नाही'} onChange={(x) => setV((s) => ({ ...s, demandId: String(x) }))} />
              </FormField>
              {demand && (
                <>
                  <FormField id="c-ward" label="वॉर्ड क्रं"><Input id="c-ward" readOnly value={demand.ward} className="bg-slate-50" /></FormField>
                  <FormField id="c-owner" label="कर देणाऱ्याचे नाव"><Input id="c-owner" readOnly value={demand.owner} className="bg-slate-50" /></FormField>
                  <FormField id="c-payer" label="रक्कम भरणाऱ्याचे नाव" required error={errors.payerName}><Input id="c-payer" value={v.payerName} error={errors.payerName} maxLength={150} onChange={set('payerName')} /></FormField>
                </>
              )}
              <FormField id="c-date" label="वसूल दिनांक" required error={errors.receiptDate}><Input id="c-date" type="date" value={v.receiptDate} max={today()} error={errors.receiptDate} onChange={set('receiptDate')} /></FormField>
              <FormField id="c-book" label="पुस्तक क्रमांक" required error={errors.bookId}>
                <Select id="c-book" options={books.map((b) => ({ ...b, label: b.full ? `${b.label} — संपले` : b.label }))} value={v.bookId} error={errors.bookId} isClearable={false} onChange={(x) => setV((s) => ({ ...s, bookId: String(x) }))} />
              </FormField>
              <FormField id="c-no" label="पावती क्रमांक" required error={errors.receiptNo} hint={book && <>या बुकमध्ये {book.label.replace(/.*\(|\)/g, '')} · {receiptNoHint(book, v.receiptNo)}</>}>
                <Input id="c-no" inputMode="numeric" value={v.receiptNo} error={errors.receiptNo} onChange={(e) => setV((s) => ({ ...s, receiptNo: e.target.value.replace(/\D/g, '') }))} />
              </FormField>
            </div>
          </Card>

          {demand && (
            <Card className="p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-semibold text-slate-900">वसूल रक्कम</h2>
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-sm" role="radiogroup" aria-label="वसूल प्रकार">
                  {[['due', 'संपूर्ण मागील'], ['current', 'संपूर्ण चालू'], ['total', 'संपूर्ण वसूल'], ['custom', 'हाताने']].map(([k, l]) => (
                    <button key={k} type="button" role="radio" aria-checked={mode === k} onClick={() => setMode(k)} className={cn('h-8 rounded-md px-3 font-medium', mode === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800')}>{l}</button>
                  ))}
                </div>
              </div>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[720px] text-sm">
                  <thead className="bg-slate-50 text-left text-xs text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-medium">कर</th>
                      <th className="px-3 py-2 text-right font-medium">मागील बाकी</th>
                      <th className="px-3 py-2 font-medium">मागील वसूल</th>
                      <th className="px-3 py-2 text-right font-medium">चालू बाकी</th>
                      <th className="px-3 py-2 font-medium">चालू वसूल</th>
                      <th className="px-3 py-2 text-right font-medium">एकूण वसूल</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {demand.heads.map((h) => (
                      <tr key={h.key}>
                        <td className="px-3 py-2 font-medium text-slate-800">{h.label}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-600">{rs(h.pendingOld)}</td>
                        <td className="px-3 py-2"><Input aria-label={`${h.label} मागील वसूल`} inputMode="decimal" className="h-9" value={take[h.key]?.old ?? ''} error={errors[`heads.${h.key}.old`]} disabled={!h.pendingOld} onChange={setAmt(h.key, 'old')} />{errors[`heads.${h.key}.old`] && <p className="mt-1 text-xs text-rose-600">{errors[`heads.${h.key}.old`]}</p>}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-600">{rs(h.pendingCurrent)}</td>
                        <td className="px-3 py-2"><Input aria-label={`${h.label} चालू वसूल`} inputMode="decimal" className="h-9" value={take[h.key]?.current ?? ''} error={errors[`heads.${h.key}.current`]} disabled={!h.pendingCurrent} onChange={setAmt(h.key, 'current')} />{errors[`heads.${h.key}.current`] && <p className="mt-1 text-xs text-rose-600">{errors[`heads.${h.key}.current`]}</p>}</td>
                        <td className="px-3 py-2 text-right font-medium tabular-nums">{rs(n(take[h.key]?.old) + n(take[h.key]?.current))}</td>
                      </tr>
                    ))}
                    {EXTRA.map(([k, l]) => {
                      const pending = k === 'penaltyOld' ? demand.penaltyOld.pending : k === 'penaltyCurrent' ? demand.penaltyCurrent.pending : demand.noticeFee.pending;
                      if (!pending) return null;
                      return (
                        <tr key={k}>
                          <td className="px-3 py-2 font-medium text-slate-800">{l}</td>
                          <td className="px-3 py-2 text-right tabular-nums text-slate-600" colSpan={k === 'penaltyOld' ? 1 : 3}>{rs(pending)}</td>
                          {k === 'penaltyOld' && <td colSpan={2} className="px-3 py-2"><Input aria-label={l} inputMode="decimal" className="h-9 max-w-[180px]" value={take[k] ?? ''} error={errors[k]} onChange={setAmt(k)} /></td>}
                          {k !== 'penaltyOld' && <td className="px-3 py-2"><Input aria-label={l} inputMode="decimal" className="h-9" value={take[k] ?? ''} error={errors[k]} onChange={setAmt(k)} /></td>}
                          <td className="px-3 py-2 text-right font-medium tabular-nums">{rs(n(take[k]))}</td>
                        </tr>
                      );
                    })}
                    {demand.discount.pending > 0 && (
                      <tr>
                        <td className="px-3 py-2 font-medium text-slate-800">सूट (−)</td>
                        <td className="px-3 py-2 text-right tabular-nums text-slate-600" colSpan={3}>{rs(demand.discount.pending)}</td>
                        <td className="px-3 py-2"><Input aria-label="सूट" inputMode="decimal" className="h-9" value={take.discount ?? ''} error={errors.discount} onChange={setAmt('discount')} /></td>
                        <td className="px-3 py-2 text-right font-medium tabular-nums text-emerald-700">−{rs(n(take.discount))}</td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-900">
                    <tr>
                      <td className="px-3 py-2.5">एकूण</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{rs(demand.totalOld - demand.heads.reduce((s, h) => s + h.collectedOld, 0) - demand.penaltyOld.collected)}</td>
                      <td className="px-3 py-2.5 tabular-nums">{rs(totalOld)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{rs(demand.pending - (demand.totalOld - demand.heads.reduce((s, h) => s + h.collectedOld, 0) - demand.penaltyOld.collected))}</td>
                      <td className="px-3 py-2.5 tabular-nums">{rs(totalCurrent)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{rs(amount)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              {errors.amount && <p className="mt-2 text-sm text-rose-600">{errors.amount}</p>}
            </Card>
          )}

          {demand && (
            <Card className="p-5">
              <h2 className="mb-4 text-base font-semibold text-slate-900">वसूल प्रकार</h2>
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
                  <FormField id="c-bank" label="चेक / रक्कम जमा बँकेचे नाव" required error={errors.bankId}>
                    <Select id="c-bank" options={banks} value={v.bankId} error={errors.bankId} isClearable={false} placeholder={banks.length ? undefined : 'बँक माहिती नोंदवलेली नाही'} onChange={(x) => setV((s) => ({ ...s, bankId: String(x) }))} />
                  </FormField>
                  {v.paymentMode === 'cheque' ? (
                    <>
                      <FormField id="c-drawee" label="खातेदार बँकेचे नाव" required error={errors.draweeBank}><Input id="c-drawee" value={v.draweeBank} error={errors.draweeBank} maxLength={150} onChange={set('draweeBank')} /></FormField>
                      <FormField id="c-chq" label="चेक नंबर" required error={errors.chequeNo}><Input id="c-chq" inputMode="numeric" maxLength={6} value={v.chequeNo} error={errors.chequeNo} onChange={(e) => setV((s) => ({ ...s, chequeNo: e.target.value.replace(/\D/g, '') }))} /></FormField>
                      <FormField id="c-chqd" label="चेक दिनांक" required error={errors.chequeDate}><Input id="c-chqd" type="date" value={v.chequeDate} error={errors.chequeDate} onChange={set('chequeDate')} /></FormField>
                    </>
                  ) : (
                    <>
                      <FormField id="c-ref1" label="NEFT / RTGS / व्यवहार संदर्भ १" required error={errors.ref1}><Input id="c-ref1" value={v.ref1} error={errors.ref1} maxLength={60} onChange={set('ref1')} /></FormField>
                      <FormField id="c-ref2" label="संदर्भ २"><Input id="c-ref2" value={v.ref2} maxLength={60} onChange={set('ref2')} /></FormField>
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
              <p className="py-6 text-center text-sm text-slate-500">मालमत्ता निवडल्यावर बाकी रक्कम येथे दिसेल.</p>
            ) : (
              <dl className="mt-3 flex flex-col divide-y divide-slate-200 text-sm">
                <div className="flex justify-between py-2"><dt className="text-slate-600">एकूण मागणी</dt><dd className="tabular-nums">{rs(demand.total)}</dd></div>
                <div className="flex justify-between py-2"><dt className="text-slate-600">आधी वसूल</dt><dd className="tabular-nums text-emerald-700">{rs(demand.collected)}</dd></div>
                <div className="flex justify-between py-2"><dt className="text-slate-600">बाकी</dt><dd className="font-medium tabular-nums">{rs(demand.pending)}</dd></div>
                <div className="flex justify-between py-2"><dt className="text-slate-600">मागील वसूल</dt><dd className="tabular-nums">{rs(totalOld)}</dd></div>
                <div className="flex justify-between py-2"><dt className="text-slate-600">चालू वसूल</dt><dd className="tabular-nums">{rs(totalCurrent)}</dd></div>
                {n(take.discount) > 0 && <div className="flex justify-between py-2"><dt className="text-slate-600">सूट (−)</dt><dd className="tabular-nums text-emerald-700">−{rs(n(take.discount))}</dd></div>}
                <div className="flex justify-between pt-3"><dt className="font-semibold text-slate-900">जमा रक्कम</dt><dd className="text-xl font-bold tabular-nums text-slate-900">{rs(amount)}</dd></div>
                <div className="flex justify-between pt-2 text-xs"><dt className="text-slate-500">वसुलीनंतर बाकी</dt><dd className="tabular-nums text-slate-700">{rs(Math.max(0, demand.pending - amount))}</dd></div>
              </dl>
            )}
            <Button className="mt-5 w-full" size="lg" loading={saving} disabled={!demand || amount <= 0 || !v.bookId || !v.receiptNo} onClick={save}>
              पावती तयार करा
            </Button>
          </Card>
        </aside>
      </div>
    </>
  );
}

export default function CollectPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
