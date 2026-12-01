import { useEffect, useMemo, useState } from 'react';
import { useGp, gpPath } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Badge, Card, FormField, Input, Select } from '../../../components/ui';
import { showApiError } from '../../../utils/notify';
import { rs, dmy, useFinancialYears } from '../../../utils/egramPrint';
import { FilterCard, ReportActions, ReportBody, num, td, th, thisMonth, useFunds } from './shared';

const MONTH_HEADERS = ['अ.क्र.', 'जमा / खर्च', 'चेक क्रमांक', 'चेक दिल्याची दिनांक', 'नाव', 'बँक', 'चेक दिल्याची रक्कम', 'स्थिती', 'चेक वटल्याची दिनांक'];
const YEAR_HEADERS = ['महिना', 'महिन्या अखेर शिल्लक (रोकड वही)', 'पासबुक अखेर शिल्लक', 'दैनंदिन व पासबुक मधील फरक', 'न वटलेले जमा चेक', 'न वटलेले खर्च चेक'];

function Diff({ v }) {
  return <span className={v === 0 ? 'text-emerald-700' : 'text-rose-700'}>{rs(v)}</span>;
}

function Summary({ m }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Card className="p-4"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">महिन्या अखेर शिल्लक (रोकड वही)</p><p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{rs(m.bookBalance)}</p><p className="mt-1 text-xs text-slate-500">{dmy(m.last)} रोजी बँक शिल्लक</p></Card>
      <Card className="p-4"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">पासबुक अखेर शिल्लक</p><p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{rs(m.passbookBalance)}</p><p className="mt-1 text-xs text-slate-500">न वटलेल्या चेकनुसार अपेक्षित</p></Card>
      <Card className="p-4 border-brand-200"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">दैनंदिन व पासबुक मधील फरक</p><p className="mt-1 text-xl font-semibold tabular-nums"><Diff v={m.difference} /></p><p className="mt-1 text-xs text-slate-500">जमा {m.unclearedReceipts.count} चेक {rs(m.unclearedReceipts.amount)} · खर्च {m.unclearedPayments.count} चेक {rs(m.unclearedPayments.amount)}</p></Card>
    </div>
  );
}

/**
 * ताळमेळ पत्रक — bank reconciliation of a fund.
 * `yearly` lists one row per month of the financial year; otherwise one month with its uncleared cheques.
 */
function Screen({ yearly }) {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n5(gp.id), [gp.id]);
  const funds = useFunds();
  const years = useFinancialYears();
  const [f, setF] = useState({ fundId: '', month: thisMonth(), financialYearId: '' });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const cur = years.find((y) => y.isCurrent) || years[0];
    if (cur && !f.financialYearId) setF((x) => ({ ...x, financialYearId: String(cur.value) }));
  }, [years, f.financialYearId]);

  const run = async () => {
    setLoading(true);
    try {
      setData(yearly ? await api.reconcileYearly({ fundId: f.fundId, financialYearId: f.financialYearId }) : await api.reconcile({ fundId: f.fundId, month: f.month }));
    } catch (err) {
      showApiError(err);
    } finally {
      setLoading(false);
    }
  };
  const fund = funds.find((x) => String(x.value) === f.fundId)?.label || '';
  const title = yearly ? `वार्षिक ताळमेळ पत्रक ${data?.financialYear || ''} — ${fund} — ${gpPath(gp)}` : `महिन्यानुसार ताळमेळ पत्रक ${data?.monthLabel || ''} — ${fund} — ${gpPath(gp)}`;
  const flat = () => (yearly
    ? data.months.map((m) => [m.monthLabel, m.bookBalance, m.passbookBalance, m.difference, `${m.unclearedReceipts.count} · ${m.unclearedReceipts.amount}`, `${m.unclearedPayments.count} · ${m.unclearedPayments.amount}`])
    : data.cheques.map((c, i) => [i + 1, c.kindLabel, c.chequeNo, dmy(c.chequeDate), c.party || '', c.bank || '', c.amount, c.statusLabel, c.clearedOn ? dmy(c.clearedOn) : '']));
  const hasRows = yearly ? data?.months?.length > 0 : Boolean(data);
  const ready = f.fundId && (yearly ? f.financialYearId : f.month);

  return (
    <>
      <PageHeader title={yearly ? 'वार्षिक ताळमेळ पत्रक' : 'महिन्यानुसार ताळमेळ पत्रक'} subtitle="नमुना क्रमांक ५ क — बँक ताळमेळ" actions={<ReportActions show={hasRows} title={title} headers={yearly ? YEAR_HEADERS : MONTH_HEADERS} rows={flat} />} />
      <FilterCard onRun={run} loading={loading} disabled={!ready}>
        <FormField id="n5r-fund" label="योजनेचे (फंडाचे) नाव" required><Select id="n5r-fund" options={funds} value={f.fundId} onChange={(v) => setF((s) => ({ ...s, fundId: v ? String(v) : '' }))} /></FormField>
        {yearly ? (
          <FormField id="n5r-fy" label="आर्थिक वर्ष" required><Select id="n5r-fy" options={years} value={f.financialYearId} isClearable={false} onChange={(v) => setF((s) => ({ ...s, financialYearId: v ? String(v) : '' }))} /></FormField>
        ) : (
          <FormField id="n5r-month" label="महिना" required><Input id="n5r-month" type="month" value={f.month} max={thisMonth()} onChange={(e) => setF((s) => ({ ...s, month: e.target.value }))} /></FormField>
        )}
      </FilterCard>
      <ReportBody loading={loading} data={data} empty={yearly && data && data.months.length === 0}>
        {data && yearly && (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <caption className="sr-only">{title}</caption>
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>{YEAR_HEADERS.map((h, i) => <th key={h} className={th(i >= 1)}>{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.months.map((m) => (
                    <tr key={m.month}>
                      <td className={`${td} font-medium text-slate-900`}>{m.monthLabel}</td>
                      <td className={num}>{rs(m.bookBalance)}</td>
                      <td className={num}>{rs(m.passbookBalance)}</td>
                      <td className={`${num} font-semibold`}><Diff v={m.difference} /></td>
                      <td className={num}>{m.unclearedReceipts.count} · {rs(m.unclearedReceipts.amount)}</td>
                      <td className={num}>{m.unclearedPayments.count} · {rs(m.unclearedPayments.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="border-t border-slate-200 px-5 py-3 text-xs text-slate-500">आर्थिक वर्ष {data.financialYear} · पासबुक शिल्लक = रोकड वही शिल्लक − न वटलेले जमा चेक + न वटलेले खर्च चेक (नमुना ७ चेक स्थितीनुसार).</p>
          </Card>
        )}
        {data && !yearly && (
          <>
            <Summary m={data} />
            <Card className="mt-5 overflow-hidden">
              <div className="border-b border-slate-200 px-5 py-3 text-sm font-medium text-slate-800">{data.monthLabel} अखेर न वटलेले चेक</div>
              {data.cheques.length === 0 ? (
                <p className="px-5 py-6 text-sm text-slate-500">या महिना अखेर न वटलेला एकही चेक नाही — रोकड वही व पासबुक जुळतात.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1000px] text-sm">
                    <caption className="sr-only">{title}</caption>
                    <thead className="bg-slate-50 text-left text-xs text-slate-500">
                      <tr>{MONTH_HEADERS.map((h, i) => <th key={h} className={th(i === 6)}>{h}</th>)}</tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.cheques.map((c, i) => (
                        <tr key={`${c.kind}-${c.chequeNo}-${i}`}>
                          <td className={`${td} text-slate-500`}>{i + 1}</td>
                          <td className={td}><Badge tone={c.kind === 'receipt' ? 'success' : 'warning'}>{c.kindLabel}</Badge></td>
                          <td className={`${td} font-medium text-slate-900`}>{c.chequeNo}</td>
                          <td className={td}>{dmy(c.chequeDate)}</td>
                          <td className={td}>{c.party || '—'}</td>
                          <td className={td}>{c.bank || '—'}</td>
                          <td className={num}>{rs(c.amount)}</td>
                          <td className={td}><Badge tone={c.status === 'cleared' ? 'success' : 'warning'}>{c.statusLabel}</Badge></td>
                          <td className={td}>{c.clearedOn ? dmy(c.clearedOn) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </>
        )}
      </ReportBody>
    </>
  );
}

export default function N5kReconcilePage({ yearly = false }) {
  return (
    <RequireGp>
      <Screen yearly={yearly} />
    </RequireGp>
  );
}
