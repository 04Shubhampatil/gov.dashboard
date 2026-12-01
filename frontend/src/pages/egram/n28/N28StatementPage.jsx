import { useEffect, useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import { useGp, gpPath } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Button, Card, EmptyState, FormField, Select, Skeleton } from '../../../components/ui';
import { exportExcel } from '../../../utils/excel';
import { showApiError } from '../../../utils/notify';
import { dmy, esc, printDocument, rs, useFinancialYears } from '../../../utils/egramPrint';
import { num, td, th } from '../n5/shared';

const M_HEADERS = ['महिना', 'प्रमाणके', 'या महिन्यातील खर्च', 'एकूण खर्च (वर्षारंभापासून)', 'खर्च करावयाची शिल्लक', 'पूर्तता %'];
const V_HEADERS = ['दिनांक', 'व्हा. क्र.', 'कोणास अदा केले', 'कोणत्या कारणासाठी', 'निधी', 'खर्चाचे लेखाशीर्ष', 'ठराव', 'रक्कम'];
const pct = (v) => (v === null || v === undefined ? '—' : `${v.toFixed(2)}%`);
const mCells = (m, noBudget) => [m.label, m.count || '—', m.amount ? rs(m.amount) : '—', rs(m.cumulative), noBudget ? '—' : rs(m.balance), pct(m.pctDone)];
const vCells = (v) => [dmy(v.date), v.voucherNo, v.payee, v.purpose, v.fund, v.account || '—', v.resolutionNo || '—', rs(v.amount)];

function printHtml(d, gp) {
  const mRows = d.months.map((m) => `<tr>${mCells(m, d.budgetBase === 0).map((c, k) => `<td${k ? ' class="n"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('');
  const vRows = d.vouchers.map((v) => `<tr>${vCells(v).map((c, k) => `<td${k === 7 ? ' class="n"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('');
  return `<div class="doc"><h1>नमुना क्रमांक २८</h1><h2>मागासवर्गीयांकरीता खर्चाचे मासिक विवरण</h2>
<p class="sub">${esc(gpPath(gp))} · आर्थिक वर्ष ${esc(d.financialYear)}</p>
<table><tbody>
<tr><td>मंजूर खर्च अंदाज (नमुना १)</td><td class="n">${rs(d.budgetBase)}</td><td>खर्च करावयाची रक्कम (${d.pct}%)</td><td class="n">${rs(d.required)}</td></tr>
<tr><td>वर्षात झालेला खर्च</td><td class="n">${rs(d.spent)}</td><td>शिल्लक</td><td class="n">${d.budgetBase === 0 ? '—' : rs(d.balance)}</td></tr></tbody></table>
<table><thead><tr>${M_HEADERS.map((h, k) => `<th${k ? ' class="n"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${mRows}</tbody></table>
${d.vouchers.length ? `<h2>खर्चाचा तपशील</h2><table><thead><tr>${V_HEADERS.map((h, k) => `<th${k === 7 ? ' class="n"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${vRows}
<tr class="tot"><td colspan="7">एकूण</td><td class="n">${rs(d.spent)}</td></tr></tbody></table>` : ''}
<div class="sign"><span>सरपंच</span><span>ग्रामसेवक / ग्रामविकास अधिकारी</span></div></div>`;
}

/** मागासवर्गीय करीता खर्चाचे मासिक विवरण — the 15% reservation against the "मागासवर्गीय १५%" vouchers, month by month. */
function Screen() {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n28(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [fyId, setFyId] = useState('');
  const [data, setData] = useState(null);

  useEffect(() => {
    const cur = years.find((y) => y.isCurrent) || years[0];
    if (cur && !fyId) setFyId(String(cur.value));
  }, [years, fyId]);
  useEffect(() => {
    if (!fyId) return;
    let stale = false;
    setData(null);
    api.statement({ financialYearId: fyId }).then((d) => { if (!stale) setData(d); }).catch((e) => { if (!stale) { setData(null); showApiError(e); } });
    return () => { stale = true; };
  }, [api, fyId]);

  const print = () => { try { printDocument(`नमुना २८ ${data.financialYear}`, printHtml(data, gp)); } catch (e) { showApiError(e); } };
  const excel = () => exportExcel('नमुना २८ मागासवर्गीय खर्च', M_HEADERS, [...data.months.map((m) => mCells(m, data.budgetBase === 0)), ['एकूण', data.vouchers.length, rs(data.spent), rs(data.spent), data.budgetBase === 0 ? '—' : rs(data.balance), pct(data.pctDone)]]);

  return (
    <>
      <PageHeader
        title="मागासवर्गीय करीता खर्चाचे मासिक विवरण"
        subtitle="नमुना क्रमांक २८"
        description="नमुना १ मधील मंजूर खर्च अंदाजाच्या १५% रक्कम व नमुना १२ मधील 'मागासवर्गीय १५%' प्रकारचे दिलेले प्रमाणक — महिनानिहाय आपोआप"
        actions={data && (
          <>
            <Button variant="secondary" onClick={excel}>Excel</Button>
            <Button variant="secondary" icon={Printer} onClick={print}>प्रिंट</Button>
          </>
        )}
      />
      <Card className="mb-5 flex flex-wrap items-end gap-4 p-5">
        <FormField id="n28-fy" label="आर्थिक वर्ष" required className="w-full sm:w-56"><Select id="n28-fy" options={years} value={fyId} isClearable={false} onChange={(x) => setFyId(x ? String(x) : '')} /></FormField>
      </Card>
      {!data ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          <div className="mb-5 grid gap-3 sm:grid-cols-4">
            {[
              ['मंजूर खर्च अंदाज (नमुना १)', rs(data.budgetBase)],
              [`खर्च करावयाची रक्कम (${data.pct}%)`, rs(data.required)],
              ['वर्षात झालेला खर्च', `${rs(data.spent)}${data.pctDone === null ? '' : ` (${pct(data.pctDone)})`}`],
              ['खर्च करावयाची शिल्लक', data.budgetBase === 0 ? '—' : rs(data.balance)],
            ].map(([l, val]) => (
              <Card key={l} className="p-4"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{l}</p><p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{val}</p></Card>
            ))}
          </div>
          {data.budgetBase === 0 && (
            <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">या वर्षाचा नमुना १ अर्थसंकल्प (खर्च बाजू) भरलेला नाही — त्यामुळे १५% रक्कम काढता येत नाही.</p>
          )}
          <Card className="mb-5 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <caption className="sr-only">महिनानिहाय मागासवर्गीय खर्च {data.financialYear}</caption>
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>{M_HEADERS.map((h, k) => <th key={h} className={th(k > 0)}>{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.months.map((m) => (
                    <tr key={m.month} className={m.count ? '' : 'text-slate-400'}>
                      {mCells(m, data.budgetBase === 0).map((c, k) => <td key={k} className={k ? `${num} ${k === 4 && m.balance < 0 && data.budgetBase !== 0 ? 'text-rose-700' : ''}` : `${td} font-medium text-slate-900`}>{c}</td>)}
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-semibold text-slate-900">
                  <tr><td className="px-3 py-2.5">एकूण</td><td className={num}>{data.vouchers.length}</td><td className={num}>{rs(data.spent)}</td><td className={num}>{rs(data.spent)}</td><td className={num}>{data.budgetBase === 0 ? '—' : rs(data.balance)}</td><td className={num}>{pct(data.pctDone)}</td></tr>
                </tfoot>
              </table>
            </div>
          </Card>
          <h2 className="mb-3 text-base font-semibold text-slate-900">खर्चाचा तपशील</h2>
          {data.vouchers.length === 0 ? (
            <EmptyState title="या वर्षात मागासवर्गीय खर्चाचे प्रमाणक नाही" description="नमुना १२ मध्ये प्रमाणक भरताना खर्च प्रकार 'मागासवर्गीय १५%' निवडा व प्रमाणक दिलेले (issued) करा" />
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[980px] text-sm">
                  <caption className="sr-only">मागासवर्गीय खर्चाचे प्रमाणक</caption>
                  <thead className="bg-slate-50 text-left text-xs text-slate-500">
                    <tr>{V_HEADERS.map((h, k) => <th key={h} className={th(k === 7)}>{h}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.vouchers.map((v) => (
                      <tr key={v.id}>{vCells(v).map((c, k) => <td key={k} className={k === 7 ? num : `${td} ${k === 2 ? 'font-medium text-slate-900' : ''}`}>{c}</td>)}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}
    </>
  );
}

export default function N28StatementPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
