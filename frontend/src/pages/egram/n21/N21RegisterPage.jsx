import { useMemo, useState } from 'react';
import { useGp, gpPath } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Button, Card, FormField, Input, Select } from '../../../components/ui';
import { exportExcel } from '../../../utils/excel';
import { showApiError } from '../../../utils/notify';
import { esc, printDocument, rs } from '../../../utils/egramPrint';
import { FilterCard, ReportBody, num, td, th, thisMonth, useFunds } from '../n5/shared';
import { monthLabel } from '../n19/N19AttendancePage';
import { DED, EARN } from './N21SalariesPage';

const COLS = [...EARN, ['gross', 'एकूण वेतन'], ...DED, ['deductions', 'एकूण कपात'], ['net', 'निव्वळ वेतन']];

/** कर्मचारी पगार अहवाल — नमुना २१ monthly salary register. */
function Screen() {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n21(gp.id), [gp.id]);
  const funds = useFunds();
  const [f, setF] = useState({ month: thisMonth(), fundId: '' });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const fund = funds.find((x) => String(x.value) === f.fundId)?.label || '';

  const run = async () => {
    setLoading(true);
    try { setData(await api.register({ month: f.month, fundId: f.fundId })); } catch (err) { showApiError(err); } finally { setLoading(false); }
  };
  const headers = ['व्हा.', 'कर्मचारी', 'पदनाम', ...COLS.map(([, l]) => l), 'अदा प्रकार', 'सही'];
  const print = () => {
    const body = data.rows.map((r) => `<tr><td>${r.voucherNo}</td><td>${esc(r.employee)}</td><td>${esc(r.post)}</td>${COLS.map(([k]) => `<td class="n">${rs(r[k])}</td>`).join('')}<td>${esc(r.paymentModeLabel)}</td><td></td></tr>`).join('');
    const html = `<div class="doc"><h1>नमुना क्रमांक २१</h1><h2>कर्मचारी पगार नोंदवही</h2><p class="sub">${esc(gpPath(gp))} · ${esc(fund)} · ${esc(monthLabel(f.month))}</p>
<table style="font-size:10.5px"><thead><tr>${headers.map((h, k) => `<th${k >= 3 && k < 3 + COLS.length ? ' class="n"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body}
<tr class="tot"><td colspan="3">एकूण</td>${COLS.map(([k]) => `<td class="n">${rs(data.totals[k])}</td>`).join('')}<td colspan="2"></td></tr></tbody></table>
<div class="sign"><span>सरपंच</span><span>ग्रामसेवक / ग्रामविकास अधिकारी</span></div></div>`;
    try { printDocument('नमुना २१', html, { landscape: true }); } catch (e) { showApiError(e); }
  };

  return (
    <>
      <PageHeader
        title="कर्मचारी पगार अहवाल"
        subtitle="नमुना क्रमांक २१ — मासिक पगार नोंदवही"
        actions={data?.rows?.length > 0 && (
          <>
            <Button variant="secondary" onClick={() => exportExcel(`नमुना २१ पगार ${f.month}`, headers.slice(0, -1), data.rows.map((r) => [r.voucherNo, r.employee, r.post, ...COLS.map(([k]) => r[k]), r.paymentModeLabel]))}>Excel</Button>
            <Button variant="secondary" onClick={print}>प्रिंट</Button>
          </>
        )}
      />
      <FilterCard onRun={run} loading={loading} disabled={!f.month || !f.fundId}>
        <FormField id="r21-fund" label="योजनेचे नाव" required><Select id="r21-fund" options={funds} value={f.fundId} onChange={(x) => setF((s) => ({ ...s, fundId: x ? String(x) : '' }))} /></FormField>
        <FormField id="r21-month" label="महिना" required><Input id="r21-month" type="month" value={f.month} onChange={(e) => setF((s) => ({ ...s, month: e.target.value }))} /></FormField>
      </FilterCard>
      <ReportBody loading={loading} data={data} empty={data && data.rows.length === 0}>
        {data && (
          <>
            <div className="mb-5 grid gap-3 sm:grid-cols-4">
              {[['कर्मचारी', data.rows.length], ['एकूण वेतन', rs(data.totals.gross)], ['एकूण कपात', rs(data.totals.deductions)], ['निव्वळ अदा', rs(data.totals.net)]].map(([l, val]) => (
                <Card key={l} className="p-4"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{l}</p><p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{val}</p></Card>
              ))}
            </div>
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1500px] text-sm">
                  <caption className="sr-only">पगार नोंदवही {monthLabel(data.month)}</caption>
                  <thead className="bg-slate-50 text-left text-xs text-slate-500">
                    <tr><th className={th()}>व्हा.</th><th className={th()}>कर्मचारी</th>{COLS.map(([k, l]) => <th key={k} className={`${th(true)} ${['gross', 'deductions', 'net'].includes(k) ? 'text-slate-700' : ''}`}>{l}</th>)}<th className={th()}>अदा प्रकार</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.rows.map((r) => (
                      <tr key={r.id}>
                        <td className={td}>{r.voucherNo}</td>
                        <td className={`${td} whitespace-nowrap font-medium text-slate-900`}>{r.employee}<span className="block text-xs font-normal text-slate-500">{r.post}</span></td>
                        {COLS.map(([k]) => <td key={k} className={`${num} ${['gross', 'deductions', 'net'].includes(k) ? 'font-semibold text-slate-900' : ''}`}>{rs(r[k])}</td>)}
                        <td className={td}>{r.paymentModeLabel}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-semibold text-slate-900">
                    <tr><td colSpan={2} className="px-3 py-2.5">एकूण</td>{COLS.map(([k]) => <td key={k} className={num}>{rs(data.totals[k])}</td>)}<td /></tr>
                  </tfoot>
                </table>
              </div>
            </Card>
          </>
        )}
      </ReportBody>
    </>
  );
}

export default function N21RegisterPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
