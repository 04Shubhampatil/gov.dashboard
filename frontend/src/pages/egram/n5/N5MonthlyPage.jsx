import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useGp, gpPath } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Card, FormField, Input, Select } from '../../../components/ui';
import { showApiError } from '../../../utils/notify';
import { rs, dmy } from '../../../utils/egramPrint';
import { BalanceStrip, FilterCard, ReportActions, ReportBody, num, td, th, thisMonth, useFunds } from './shared';

const HEADERS = ['दिनांक', 'सुरुवात रोख', 'सुरुवात बँक', 'रोख जमा', 'बँक जमा', 'रोख खर्च', 'बँक खर्च', 'बँक भरणा', 'अखेर रोख', 'अखेर बँक', 'नोंदी'];

/** सामान्य रोकड वही (मासिक) — day-wise totals of a month. */
function Screen() {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n5(gp.id), [gp.id]);
  const funds = useFunds();
  const [f, setF] = useState({ fundId: '', month: thisMonth() });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const run = async () => {
    setLoading(true);
    try {
      setData(await api.monthly({ fundId: f.fundId, month: f.month }));
    } catch (err) {
      showApiError(err);
    } finally {
      setLoading(false);
    }
  };
  const fund = funds.find((x) => String(x.value) === f.fundId)?.label || '';
  const title = `सामान्य रोकड वही (मासिक) ${data?.monthLabel || ''} — ${fund} — ${gpPath(gp)}`;
  const line = (d) => [d.opening.cash, d.opening.bank, d.receiptsCash, d.receiptsBank, d.paymentsCash, d.paymentsBank, d.deposits - d.withdrawals, d.closing.cash, d.closing.bank];
  const flat = () => data.days.map((d) => [dmy(d.date), ...line(d), d.entries]);

  return (
    <>
      <PageHeader title="सामान्य रोकड वही (मासिक)" subtitle="नमुना क्रमांक ५ — अहवाल" actions={<ReportActions show={data?.days?.length > 0} title={title} headers={HEADERS} rows={flat} />} />
      <FilterCard onRun={run} loading={loading} disabled={!f.fundId || !f.month}>
        <FormField id="n5m-fund" label="योजनेचे (फंडाचे) नाव" required><Select id="n5m-fund" options={funds} value={f.fundId} onChange={(v) => setF((s) => ({ ...s, fundId: v ? String(v) : '' }))} /></FormField>
        <FormField id="n5m-month" label="महिना" required><Input id="n5m-month" type="month" value={f.month} max={thisMonth()} onChange={(e) => setF((s) => ({ ...s, month: e.target.value }))} /></FormField>
      </FilterCard>
      <ReportBody loading={loading} data={data} empty={false}>
        {data && (
          <>
            <BalanceStrip items={[
              { label: `सुरुवातीची शिल्लक (${data.monthLabel})`, ...data.opening },
              { label: 'महिन्याची जमा', cash: data.receiptsCash, bank: data.receiptsBank, total: data.receiptsCash + data.receiptsBank, tone: 'border-emerald-200' },
              { label: 'महिन्याचा खर्च', cash: data.paymentsCash, bank: data.paymentsBank, total: data.paymentsCash + data.paymentsBank, tone: 'border-amber-200' },
              { label: 'महिना अखेर शिल्लक', ...data.closing, tone: 'border-brand-200' },
            ]} />
            {data.days.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">या महिन्यात या फंडात कोणतीही नोंद नाही.</p>
            ) : (
              <Card className="mt-5 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1100px] text-sm">
                    <caption className="sr-only">{title}</caption>
                    <thead className="bg-slate-50 text-left text-xs text-slate-500">
                      <tr>{HEADERS.map((h, i) => <th key={h} className={th(i >= 1)}>{h}</th>)}</tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.days.map((d) => (
                        <tr key={d.date}>
                          <td className={`${td} font-medium text-slate-900`}>
                            <Link className="text-brand-700 hover:underline" to={`/gp/n5/daybook?fundId=${f.fundId}&date=${d.date}`}>{dmy(d.date)}</Link>
                          </td>
                          {line(d).map((v, k) => <td key={k} className={num}>{rs(v)}</td>)}
                          <td className={num}>{d.entries}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-semibold text-slate-900">
                      <tr>
                        <td className="px-3 py-2.5">एकूण</td>
                        <td className={num}>{rs(data.opening.cash)}</td>
                        <td className={num}>{rs(data.opening.bank)}</td>
                        <td className={num}>{rs(data.receiptsCash)}</td>
                        <td className={num}>{rs(data.receiptsBank)}</td>
                        <td className={num}>{rs(data.paymentsCash)}</td>
                        <td className={num}>{rs(data.paymentsBank)}</td>
                        <td className={num}>{rs(data.deposits - data.withdrawals)}</td>
                        <td className={num}>{rs(data.closing.cash)}</td>
                        <td className={num}>{rs(data.closing.bank)}</td>
                        <td className={num}>{data.days.reduce((s, d) => s + d.entries, 0)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </Card>
            )}
          </>
        )}
      </ReportBody>
    </>
  );
}

export default function N5MonthlyPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
