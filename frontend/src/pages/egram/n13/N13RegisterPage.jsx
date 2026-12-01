import { useEffect, useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import { useGp, gpPath } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Button, Card, EmptyState, Skeleton } from '../../../components/ui';
import { exportExcel } from '../../../utils/excel';
import { showApiError } from '../../../utils/notify';
import { dmy, esc, printDocument, rs } from '../../../utils/egramPrint';
import { num, td, th } from '../n5/shared';

// columns of the legacy register (the last two are signed on paper)
const HEADERS = ['अ.क्र.', 'पदनाम', 'पदांची संख्या', 'मंजूर पदे', 'आदेश क्रमांक', 'आदेश दिनांक', 'पुर्णकालीक/अंशकालीक', 'मंजूर वेतनश्रेणी', 'नियुक्त केलेल्या कर्मचाऱ्याचे नाव', 'नियुक्तीचा दिनांक', 'सरपंचाची सही', 'सही'];
const cells = (r, i) => [i + 1, r.postName, r.postCount, r.sanctionedPosts, r.orderNo, dmy(r.orderDate), r.appointmentType, r.payScale, r.employeeName, dmy(r.appointmentDate), '', ''];

function printHtml(d, gp) {
  const body = d.rows.map((r, i) => `<tr>${cells(r, i).map((c, k) => `<td${[2, 3].includes(k) ? ' class="n"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('');
  return `<div class="doc"><h1>नमुना क्रमांक १३</h1><h2>कर्मचारी वर्गाची सूची व वेतन श्रेणी नोंद वही</h2>
<p class="sub">${esc(gpPath(gp))}</p>
<table><thead><tr>${HEADERS.map((h, k) => `<th${[2, 3].includes(k) ? ' class="n"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>
<p class="note">मंजूर पदे ${d.totals.sanctioned} · नियुक्त ${d.totals.appointed} · रिक्त ${d.totals.vacant}</p>
<div class="sign"><span>सरपंच</span><span>ग्रामसेवक / ग्रामविकास अधिकारी</span></div></div>`;
}

/** कर्मचारी वर्गाची सूची व वेतन श्रेणी नोंद वही — नमुना १३ register. */
function Screen() {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n13(gp.id), [gp.id]);
  const [data, setData] = useState(null);

  useEffect(() => {
    api.register().then(setData).catch((e) => { showApiError(e); setData({ rows: [], posts: [], totals: { appointed: 0, sanctioned: 0, vacant: 0, monthlyPay: 0 } }); });
  }, [api]);

  const print = () => { try { printDocument('नमुना १३', printHtml(data, gp), { landscape: true }); } catch (e) { showApiError(e); } };
  const excel = () => exportExcel('नमुना १३ कर्मचारी नोंदवही', HEADERS.slice(0, 10), data.rows.map((r, i) => cells(r, i).slice(0, 10)));

  return (
    <>
      <PageHeader
        title="कर्मचारी वर्गाची सूची व वेतन श्रेणी नोंद वही"
        subtitle="नमुना क्रमांक १३ — अहवाल"
        description="'कर्मचारी वर्गाची श्रेणी' मधील नियुक्त्या व 'कर्मचारी वर्गाची सूची' मधील मंजूर पदे"
        actions={data?.rows?.length > 0 && (
          <>
            <Button variant="secondary" onClick={excel}>Excel</Button>
            <Button variant="secondary" icon={Printer} onClick={print}>प्रिंट</Button>
          </>
        )}
      />
      {!data ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          <div className="mb-5 grid gap-3 sm:grid-cols-4">
            {[['मंजूर पदे', data.totals.sanctioned], ['नियुक्त कर्मचारी', data.totals.appointed], ['रिक्त पदे', data.totals.vacant], ['एकूण मासिक वेतन', rs(data.totals.monthlyPay)]].map(([l, v]) => (
              <Card key={l} className="p-4"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{l}</p><p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{v}</p></Card>
            ))}
          </div>
          {data.rows.length === 0 ? (
            <EmptyState title="नियुक्ती नोंद नाही" description="'कर्मचारी वर्गाची श्रेणी' मध्ये नियुक्त्या भरा" />
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1300px] text-sm">
                  <caption className="sr-only">नमुना १३ नोंदवही</caption>
                  <thead className="bg-slate-50 text-left text-xs text-slate-500">
                    <tr>{HEADERS.slice(0, 10).map((h, k) => <th key={h} className={th(k === 2 || k === 3)}>{h}</th>)}<th className={th(true)}>वेतन</th><th className={th(true)}>रिक्त पदे</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.rows.map((r, i) => (
                      <tr key={r.id}>
                        {cells(r, i).slice(0, 10).map((c, k) => <td key={k} className={k === 2 || k === 3 ? num : `${td} ${k === 1 || k === 8 ? 'font-medium text-slate-900' : ''}`}>{c}</td>)}
                        <td className={num}>{rs(r.pay)}</td>
                        <td className={num}>{r.vacantPosts}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
          {data.posts.length > 0 && (
            <Card className="mt-5 overflow-hidden">
              <div className="border-b border-slate-200 px-5 py-3 text-sm font-semibold text-slate-800">मंजूर पदांची सूची</div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[800px] text-sm">
                  <caption className="sr-only">मंजूर पदे</caption>
                  <thead className="bg-slate-50 text-left text-xs text-slate-500">
                    <tr>{['अनुक्रमांक', 'पदनाव', 'पदांची संख्या', 'मंजूर पदे', 'मंजूर वेतनश्रेणी', 'आदेश क्रमांक', 'आदेश दिनांक', 'नेमणुकीचा प्रकार'].map((h, k) => <th key={h} className={th(k === 2 || k === 3)}>{h}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.posts.map((p) => (
                      <tr key={p.id}>
                        <td className={td}>{p.srNo}</td><td className={`${td} font-medium text-slate-900`}>{p.postName}</td><td className={num}>{p.postCount}</td><td className={num}>{p.sanctionedPosts}</td>
                        <td className={td}>{p.payScale}</td><td className={td}>{p.orderNo}</td><td className={td}>{dmy(p.orderDate)}</td><td className={td}>{p.appointmentType}</td>
                      </tr>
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

export default function N13RegisterPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
