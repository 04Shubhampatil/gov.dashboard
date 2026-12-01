import { useEffect, useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import { useGp, gpPath } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Badge, Button, Card, EmptyState, FormField, Select, Skeleton } from '../../../components/ui';
import { exportExcel } from '../../../utils/excel';
import { showApiError } from '../../../utils/notify';
import { dmy, esc, printDocument, rs, useFinancialYears } from '../../../utils/egramPrint';
import { num, td, th } from '../n5/shared';

const HEADERS = ['दिनांक', 'तपशील', 'मुद्दल परतफेड', 'व्याज', 'एकूण प्रदान', 'बाकी कर्ज (मुद्दल)', 'शेरा'];

/** One loan's lines for the year: opening, loan received, each repayment, then the closing balance. */
const linesOf = (l, fyLabel) => [
  ...(l.received === 0 ? [{ key: 'o', date: '', label: `आर्थिक वर्ष ${fyLabel} सुरुवातीची बाकी`, outstanding: l.opening, strong: true }] : []),
  ...(l.received > 0 ? [{ key: 'r', date: l.receivedDate, label: 'कर्ज मिळाले', outstanding: l.received, strong: true }] : []),
  ...l.repayments.map((r) => ({ key: r.id, date: r.date, label: 'परतफेड', principal: r.principal, interest: r.interest, total: r.total, outstanding: r.outstanding, remarks: r.remarks })),
];
const cells = (x) => [x.date ? dmy(x.date) : '', x.label, x.principal === undefined ? '' : rs(x.principal), x.interest === undefined ? '' : rs(x.interest), x.total === undefined ? '' : rs(x.total), rs(x.outstanding), x.remarks || ''];
const terms = (l) => `${l.source} · मंजुरी ${l.sanctionOrder} (क्र. ${l.sanctionNo}, ${dmy(l.sanctionDate)}) · रक्कम ${rs(l.amount)} · व्याज ${l.interestRate}% · हफ्ते ${l.installments} (मुद्दल ${rs(l.installmentPrincipal)} + व्याज ${rs(l.installmentInterest)}), पहिला हफ्ता ${dmy(l.firstDueDate)}`;

function printHtml(d, gp) {
  const blocks = d.loans.map((l) => {
    const body = linesOf(l, d.financialYear).map((x) => `<tr>${cells(x).map((c, k) => `<td${k >= 2 && k <= 5 ? ' class="n"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('');
    return `<h2>${esc(`${l.srNo}. ${l.purpose}`)}</h2><p class="sub">${esc(terms(l))}</p>
<table><thead><tr>${HEADERS.map((h, k) => `<th${k >= 2 && k <= 5 ? ' class="n"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body}
<tr class="tot"><td colspan="2">वर्षातील एकूण / अखेरची बाकी</td><td class="n">${rs(l.principal)}</td><td class="n">${rs(l.interest)}</td><td class="n">${rs(l.principal + l.interest)}</td><td class="n">${rs(l.closing)}</td><td></td></tr></tbody></table>`;
  }).join('');
  const t = d.totals;
  return `<div class="doc"><h1>नमुना क्रमांक २९</h1><h2>कर्ज परतफेड नोंदवही</h2><p class="sub">${esc(gpPath(gp))} · आर्थिक वर्ष ${esc(d.financialYear)}</p>${blocks}
<table><tbody><tr class="tot"><td>सर्व कर्जे — सुरुवातीची बाकी ${rs(t.opening)} · वर्षात मिळालेले ${rs(t.received)} · मुद्दल परतफेड ${rs(t.principal)} · व्याज ${rs(t.interest)} · अखेरची बाकी ${rs(t.closing)}</td></tr></tbody></table>
<div class="sign"><span>सरपंच</span><span>ग्रामसेवक / ग्रामविकास अधिकारी</span></div></div>`;
}

/** कर्ज परतफेड नोंदवही — every loan's opening balance, repayments and closing balance for a year. */
function Screen() {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n29(gp.id), [gp.id]);
  const loansApi = useMemo(() => egramApi.master(gp.id, 'n17-loans'), [gp.id]);
  const years = useFinancialYears();
  const [fyId, setFyId] = useState('');
  const [loanId, setLoanId] = useState('');
  const [loanOpts, setLoanOpts] = useState([]);
  const [data, setData] = useState(null);

  useEffect(() => {
    const cur = years.find((y) => y.isCurrent) || years[0];
    if (cur && !fyId) setFyId(String(cur.value));
  }, [years, fyId]);
  useEffect(() => { loansApi.options().then((l) => setLoanOpts(l.map((o) => ({ value: o.id, label: o.label })))).catch(() => setLoanOpts([])); }, [loansApi]);
  useEffect(() => {
    if (!fyId) return;
    let stale = false;
    setData(null);
    api.register({ financialYearId: fyId, loanId: loanId || undefined }).then((d) => { if (!stale) setData(d); }).catch((e) => { if (!stale) { setData(null); showApiError(e); } });
    return () => { stale = true; };
  }, [api, fyId, loanId]);

  const print = () => { try { printDocument(`नमुना २९ ${data.financialYear}`, printHtml(data, gp), { landscape: true }); } catch (e) { showApiError(e); } };
  const excel = () => exportExcel('नमुना २९ कर्ज परतफेड नोंदवही', ['कर्ज', ...HEADERS], data.loans.flatMap((l) => linesOf(l, data.financialYear).map((x) => [`${l.srNo}. ${l.purpose}`, ...cells(x)])));
  const t = data?.totals;

  return (
    <>
      <PageHeader
        title="कर्ज परतफेड नोंदवही"
        subtitle="नमुना क्रमांक २९"
        description="नमुना १७ मधील कर्जे व परतफेडीवरून आपोआप — वर्षाच्या सुरुवातीची बाकी, प्रत्येक परतफेड व अखेरची बाकी"
        actions={data?.loans?.length > 0 && (
          <>
            <Button variant="secondary" onClick={excel}>Excel</Button>
            <Button variant="secondary" icon={Printer} onClick={print}>प्रिंट</Button>
          </>
        )}
      />
      <Card className="mb-5 flex flex-wrap items-end gap-4 p-5">
        <FormField id="n29-fy" label="आर्थिक वर्ष" required className="w-full sm:w-56"><Select id="n29-fy" options={years} value={fyId} isClearable={false} onChange={(x) => setFyId(x ? String(x) : '')} /></FormField>
        <FormField id="n29-loan" label="कर्ज" className="w-full sm:w-[28rem]"><Select id="n29-loan" options={loanOpts} value={loanId} placeholder="सर्व कर्जे" onChange={(x) => setLoanId(x ? String(x) : '')} /></FormField>
      </Card>
      {!data ? (
        <Skeleton className="h-64 w-full" />
      ) : data.loans.length === 0 ? (
        <EmptyState title="या वर्षात कर्जाची बाकी किंवा परतफेड नाही" description="कर्जे 'कर्ज नोंदणी' मध्ये व परतफेड नमुना १७ 'कर्ज परतफेड रक्कम' मध्ये भरा" />
      ) : (
        <>
          <div className="mb-5 grid gap-3 sm:grid-cols-5">
            {[['सुरुवातीची बाकी', t.opening], ['वर्षात मिळालेले कर्ज', t.received], ['मुद्दल परतफेड', t.principal], ['व्याज प्रदान', t.interest], ['अखेरची बाकी', t.closing]].map(([l, val]) => (
              <Card key={l} className="p-4"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{l}</p><p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{rs(val)}</p></Card>
            ))}
          </div>
          {data.loans.map((l) => (
            <Card key={l.id} className="mb-5 overflow-hidden">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">{l.srNo}. {l.purpose}</h2>
                  <p className="mt-1 text-sm text-slate-600">{terms(l)}</p>
                </div>
                <Badge tone={l.cleared ? 'success' : 'warning'}>{l.cleared ? 'कर्ज फेडले' : `हफ्ते भरले ${l.installmentsPaid} / ${l.installments}`}</Badge>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-sm">
                  <caption className="sr-only">{l.purpose} — परतफेड</caption>
                  <thead className="bg-slate-50 text-left text-xs text-slate-500">
                    <tr>{HEADERS.map((h, k) => <th key={h} className={th(k >= 2 && k <= 5)}>{h}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {linesOf(l, data.financialYear).map((x) => (
                      <tr key={x.key} className={x.strong ? 'bg-slate-50/60 font-medium text-slate-800' : ''}>
                        {cells(x).map((c, k) => <td key={k} className={k >= 2 && k <= 5 ? num : td}>{c}</td>)}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-semibold text-slate-900">
                    <tr><td colSpan={2} className="px-3 py-2.5">वर्षातील एकूण / अखेरची बाकी</td><td className={num}>{rs(l.principal)}</td><td className={num}>{rs(l.interest)}</td><td className={num}>{rs(l.principal + l.interest)}</td><td className={num}>{rs(l.closing)}</td><td /></tr>
                  </tfoot>
                </table>
              </div>
            </Card>
          ))}
        </>
      )}
    </>
  );
}

export default function N29RegisterPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
