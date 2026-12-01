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
import { monthLabel } from './N19AttendancePage';

function printHtml(d, fund, gp) {
  const days = Array.from({ length: d.daysInMonth }, (_, i) => i + 1);
  const rows = d.rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.worker)}<br><small>${esc(r.post)}</small></td>${r.attendance.map((p) => `<td style="text-align:center;padding:2px">${p ? 'P' : ''}</td>`).join('')}<td class="n">${r.days}</td><td class="n">${rs(r.dailyRate)}</td><td class="n">${rs(r.gross)}</td><td class="n">${rs(r.penalty)}</td><td class="n">${rs(r.net)}</td><td>व्हा. ${r.voucherNo}</td><td></td></tr>`).join('');
  return `<div class="doc"><h1>नमुना क्रमांक १९</h1><h2>रोजंदारीवरील मजुरांची हजेरी व मजुरी पत्रक</h2>
<p class="sub">${esc(gpPath(gp))} · ${esc(fund)} · ${esc(monthLabel(d.month))}</p>
<table style="font-size:10.5px"><thead><tr><th>क्र.</th><th>मजुराचे नाव</th>${days.map((x) => `<th style="text-align:center;padding:2px">${x}</th>`).join('')}<th class="n">दिवस</th><th class="n">दर</th><th class="n">एकूण</th><th class="n">दंड</th><th class="n">अदा</th><th>व्हा.</th><th>सही</th></tr></thead>
<tbody>${rows}<tr class="tot"><td colspan="${d.daysInMonth + 2}">एकूण</td><td class="n">${d.totals.days}</td><td></td><td class="n">${rs(d.totals.gross)}</td><td class="n">${rs(d.totals.penalty)}</td><td class="n">${rs(d.totals.net)}</td><td colspan="2"></td></tr></tbody></table>
<div class="sign"><span>सरपंच</span><span>ग्रामसेवक / ग्रामविकास अधिकारी</span></div></div>`;
}

/** खर्च पावती व्हाउचर अहवाल — नमुना १९ monthly muster and wage sheet. */
function Screen() {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n19(gp.id).muster, [gp.id]);
  const funds = useFunds();
  const [f, setF] = useState({ month: thisMonth(), fundId: '' });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const fund = funds.find((x) => String(x.value) === f.fundId)?.label || '';

  const run = async () => {
    setLoading(true);
    try {
      setData(await api({ month: f.month, fundId: f.fundId }));
    } catch (err) {
      showApiError(err);
    } finally {
      setLoading(false);
    }
  };
  const days = data ? Array.from({ length: data.daysInMonth }, (_, i) => i + 1) : [];
  const excel = () => exportExcel(`नमुना १९ मजुरी पत्रक ${f.month}`, ['व्हा क्र', 'मजुराचे नाव', 'पदनाम', 'हजर दिवस', 'दर', 'एकूण', 'दंड', 'अदा', 'अदा प्रकार'], data.rows.map((r) => [r.voucherNo, r.worker, r.post, r.days, r.dailyRate, r.gross, r.penalty, r.net, r.paymentModeLabel]));

  return (
    <>
      <PageHeader
        title="खर्च पावती व्हाउचर अहवाल"
        subtitle="नमुना क्रमांक १९ — मासिक हजेरी व मजुरी पत्रक"
        actions={data?.rows?.length > 0 && (
          <>
            <Button variant="secondary" onClick={excel}>Excel</Button>
            <Button variant="secondary" onClick={() => { try { printDocument('नमुना १९', printHtml(data, fund, gp), { landscape: true }); } catch (e) { showApiError(e); } }}>प्रिंट</Button>
          </>
        )}
      />
      <FilterCard onRun={run} loading={loading} disabled={!f.month || !f.fundId}>
        <FormField id="m19-fund" label="योजनेचे नाव" required><Select id="m19-fund" options={funds} value={f.fundId} onChange={(x) => setF((s) => ({ ...s, fundId: x ? String(x) : '' }))} /></FormField>
        <FormField id="m19-month" label="महीना" required><Input id="m19-month" type="month" value={f.month} onChange={(e) => setF((s) => ({ ...s, month: e.target.value }))} /></FormField>
      </FilterCard>
      <ReportBody loading={loading} data={data} empty={data && data.rows.length === 0}>
        {data && (
          <>
            <div className="mb-5 grid gap-3 sm:grid-cols-4">
              {[['मजूर', data.totals.workers], ['एकूण हजर दिवस', data.totals.days], ['एकूण मजुरी', rs(data.totals.gross)], ['अदा रक्कम', rs(data.totals.net)]].map(([l, val]) => (
                <Card key={l} className="p-4"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{l}</p><p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{val}</p></Card>
              ))}
            </div>
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1400px] text-sm">
                  <caption className="sr-only">मजुरी पत्रक {monthLabel(data.month)}</caption>
                  <thead className="bg-slate-50 text-left text-xs text-slate-500">
                    <tr>
                      <th className={th()}>व्हा.</th><th className={th()}>मजुराचे नाव</th>
                      {days.map((d) => <th key={d} className="px-1 py-2.5 text-center font-medium">{d}</th>)}
                      <th className={th(true)}>दिवस</th><th className={th(true)}>दर</th><th className={th(true)}>एकूण</th><th className={th(true)}>दंड</th><th className={th(true)}>अदा</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.rows.map((r) => (
                      <tr key={r.id}>
                        <td className={td}>{r.voucherNo}</td>
                        <td className={`${td} whitespace-nowrap font-medium text-slate-900`}>{r.worker}<span className="block text-xs font-normal text-slate-500">{r.post}</span></td>
                        {r.attendance.map((p, i) => <td key={i} className={`px-1 py-2 text-center text-xs ${p ? 'font-semibold text-emerald-700' : 'text-slate-300'}`}>{p ? 'P' : '·'}</td>)}
                        <td className={num}>{r.days}</td><td className={num}>{rs(r.dailyRate)}</td><td className={num}>{rs(r.gross)}</td><td className={num}>{r.penalty ? rs(r.penalty) : '—'}</td><td className={`${num} font-semibold text-slate-900`}>{rs(r.net)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-semibold text-slate-900">
                    <tr><td colSpan={days.length + 2} className="px-3 py-2.5">एकूण</td><td className={num}>{data.totals.days}</td><td /><td className={num}>{rs(data.totals.gross)}</td><td className={num}>{rs(data.totals.penalty)}</td><td className={num}>{rs(data.totals.net)}</td></tr>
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

export default function N19MusterPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
