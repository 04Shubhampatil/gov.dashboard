import { useMemo, useState } from 'react';
import { useGp, gpPath } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Badge, Card, FormField, Input, Select } from '../../../components/ui';
import { showApiError } from '../../../utils/notify';
import { rs, dmy } from '../../../utils/egramPrint';
import { BalanceStrip, FilterCard, ReportActions, ReportBody, num, td, th, today, useFunds } from './shared';

const HEADERS = ['अ.क्र.', 'दिनांक', 'नोंद', 'संदर्भ', 'नाव', 'तपशील', 'रोख जमा', 'बँक जमा', 'रोख खर्च', 'बँक खर्च', 'बँक भरणा'];
const KIND_TONE = { receipt: 'success', payment: 'warning', deposit: 'brand', withdrawal: 'brand', transfer: 'neutral' };

/**
 * सामान्य रोकड वही — one day of a fund.
 * `byReceipt` (पावती नुसार) lists the entries receipt by receipt before the day's totals.
 */
function Screen({ byReceipt }) {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n5(gp.id), [gp.id]);
  const funds = useFunds();
  const [f, setF] = useState({ fundId: '', date: today() });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const run = async () => {
    setLoading(true);
    try {
      setData(await api.daybook({ fundId: f.fundId, date: f.date }));
    } catch (err) {
      showApiError(err);
    } finally {
      setLoading(false);
    }
  };
  const fund = funds.find((x) => String(x.value) === f.fundId)?.label || '';
  const title = `सामान्य रोकड वही ${byReceipt ? '(पावती नुसार)' : '(दैनंदिन)'} ${dmy(data?.date)} — ${fund} — ${gpPath(gp)}`;
  const rows = useMemo(() => (data ? [...data.rows].sort((a, b) => (byReceipt ? String(a.ref).localeCompare(String(b.ref), 'en', { numeric: true }) : 0)) : []), [data, byReceipt]);
  const cell = (r) => [
    r.kind === 'receipt' && r.channel === 'cash' ? r.inAmt : '',
    r.kind === 'receipt' && r.channel === 'bank' ? r.inAmt : '',
    r.kind === 'payment' && r.channel === 'cash' ? r.outAmt : '',
    r.kind === 'payment' && r.channel === 'bank' ? r.outAmt : '',
    r.kind === 'deposit' ? r.toBank : r.kind === 'withdrawal' ? -r.fromBank : r.kind === 'transfer' ? r.amount : '',
  ];
  const flat = () => rows.map((r, i) => [i + 1, dmy(r.date), r.label, r.ref || '', r.party || '', r.detail || '', ...cell(r)]);

  const summary = data && (
    <>
      <BalanceStrip items={[
        { label: 'सुरुवातीची शिल्लक', ...data.opening },
        { label: 'आजची जमा', cash: data.receiptsCash, bank: data.receiptsBank, total: data.receiptsCash + data.receiptsBank, tone: 'border-emerald-200' },
        { label: 'आजचा खर्च', cash: data.paymentsCash, bank: data.paymentsBank, total: data.paymentsCash + data.paymentsBank, tone: 'border-amber-200' },
        { label: 'आजखेरची शिल्लक', ...data.closing, tone: 'border-brand-200' },
      ]} />
      <Card className="mt-4 grid gap-x-8 gap-y-2 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <div><span className="text-slate-500">बँक भरणा (ठेव)</span> <b className="float-right tabular-nums">{rs(data.deposits)}</b></div>
        <div><span className="text-slate-500">बँकेतून काढले</span> <b className="float-right tabular-nums">{rs(data.withdrawals)}</b></div>
        <div><span className="text-slate-500">जमा — न वटलेले चेक</span> <b className="float-right tabular-nums">{data.cheques.receipt.pending.count} · {rs(data.cheques.receipt.pending.amount)}</b></div>
        <div><span className="text-slate-500">जमा — वटलेले चेक</span> <b className="float-right tabular-nums">{data.cheques.receipt.cleared.count} · {rs(data.cheques.receipt.cleared.amount)}</b></div>
        <div><span className="text-slate-500">खर्च — न वटलेले चेक</span> <b className="float-right tabular-nums">{data.cheques.payment.pending.count} · {rs(data.cheques.payment.pending.amount)}</b></div>
        <div><span className="text-slate-500">खर्च — वटलेले चेक</span> <b className="float-right tabular-nums">{data.cheques.payment.cleared.count} · {rs(data.cheques.payment.cleared.amount)}</b></div>
        <div className="sm:col-span-2"><span className="text-slate-500">आर्थिक वर्ष</span> <b className="float-right">{data.financialYear}</b></div>
      </Card>
      {data.note && <p className="mt-2 text-xs text-slate-500">{data.note}</p>}
    </>
  );

  const table = data && rows.length > 0 && (
    <Card className="mt-5 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1100px] text-sm">
          <caption className="sr-only">{title}</caption>
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>{HEADERS.map((h, i) => <th key={h} className={th(i >= 6)}>{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r, i) => {
              const c = cell(r);
              return (
                <tr key={`${r.kind}-${r.ref}-${i}`}>
                  <td className={`${td} text-slate-500`}>{i + 1}</td>
                  <td className={td}>{dmy(r.date)}</td>
                  <td className={td}><Badge tone={KIND_TONE[r.kind]}>{r.label}</Badge></td>
                  <td className={`${td} font-medium text-slate-900`}>{r.ref || '—'}</td>
                  <td className={td}>{r.party || '—'}</td>
                  <td className={`${td} text-slate-600`}>{r.detail || ''}{r.chequeNo ? <span className="ml-1 text-xs text-slate-500">(चेक {r.chequeNo})</span> : null}</td>
                  {c.map((v, k) => <td key={k} className={num}>{v === '' ? '' : rs(v)}</td>)}
                </tr>
              );
            })}
          </tbody>
          <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-semibold text-slate-900">
            <tr>
              <td colSpan={6} className="px-3 py-2.5">एकूण</td>
              <td className={num}>{rs(data.receiptsCash)}</td>
              <td className={num}>{rs(data.receiptsBank)}</td>
              <td className={num}>{rs(data.paymentsCash)}</td>
              <td className={num}>{rs(data.paymentsBank)}</td>
              <td className={num}>{rs(data.deposits - data.withdrawals)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Card>
  );

  return (
    <>
      <PageHeader
        title={byReceipt ? 'सामान्य रोकड वही (पावती नुसार)' : 'सामान्य रोकड वही (दैनंदिन)'}
        subtitle="नमुना क्रमांक ५ — अहवाल"
        actions={<ReportActions show={rows.length > 0} title={title} headers={HEADERS} rows={flat} />}
      />
      <FilterCard onRun={run} loading={loading} disabled={!f.fundId || !f.date}>
        <FormField id="n5-fund" label="योजनेचे (फंडाचे) नाव" required><Select id="n5-fund" options={funds} value={f.fundId} onChange={(v) => setF((s) => ({ ...s, fundId: v ? String(v) : '' }))} /></FormField>
        <FormField id="n5-date" label="दिनांक" required><Input id="n5-date" type="date" value={f.date} max={today()} onChange={(e) => setF((s) => ({ ...s, date: e.target.value }))} /></FormField>
      </FilterCard>
      <ReportBody loading={loading} data={data} empty={false}>
        {byReceipt ? <>{table}{<div className="mt-5">{summary}</div>}</> : <>{summary}{table}</>}
        {data && rows.length === 0 && <p className="mt-4 text-sm text-slate-500">या दिवशी या फंडात कोणतीही नोंद नाही.</p>}
      </ReportBody>
    </>
  );
}

export default function N5DaybookPage({ byReceipt = false }) {
  return (
    <RequireGp>
      <Screen byReceipt={byReceipt} />
    </RequireGp>
  );
}
