import { useEffect, useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import { useGp, gpPath } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Badge, Button, Card, EmptyState, Skeleton } from '../../../components/ui';
import { exportExcel } from '../../../utils/excel';
import { showApiError } from '../../../utils/notify';
import { dmy, esc, printDocument, rs } from '../../../utils/egramPrint';
import { num, td, th } from '../n5/shared';

const HEADERS = ['क्र.', 'कामाचे नाव', 'अंदाजित रक्कम', 'मंजुरी', 'ठेकेदार', 'स्वीकृत रक्कम', 'कार्यारंभ', 'मोजमाप', 'देयके (एकूण)', 'निव्वळ देय', 'अदा (प्रमाणक)', 'शिल्लक तरतूद', 'स्थिती'];
const money = (v) => (v === null || v === undefined ? '—' : rs(v));
const cells = (r) => [r.srNo, r.name, money(r.estimate), r.sanctioned ? 'तां. व प्र. मंजूर' : 'बाकी', r.contractor || '—', money(r.accepted), r.workOrderDate ? dmy(r.workOrderDate) : '—', rs(r.measured), rs(r.billed), rs(r.net), rs(r.paid), money(r.balance), r.stage];

/** कामाचे देयक (२०) ख-१ — गोषवारा: every work's estimate, tender, measurement, bills and balance. */
function Screen() {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n20(gp.id), [gp.id]);
  const [data, setData] = useState(null);
  useEffect(() => { api.abstract().then(setData).catch((e) => { showApiError(e); setData({ rows: [], totals: {} }); }); }, [api]);

  const print = () => {
    const body = data.rows.map((r) => `<tr>${cells(r).map((c, k) => `<td${[2, 5, 7, 8, 9, 10, 11].includes(k) ? ' class="n"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('');
    const t = data.totals;
    const html = `<div class="doc"><h1>नमुना क्रमांक २० ख-१</h1><h2>कामांचा गोषवारा</h2><p class="sub">${esc(gpPath(gp))}</p>
<table style="font-size:11px"><thead><tr>${HEADERS.map((h, k) => `<th${[2, 5, 7, 8, 9, 10, 11].includes(k) ? ' class="n"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body}
<tr class="tot"><td colspan="2">एकूण</td><td class="n">${rs(t.estimate)}</td><td></td><td></td><td class="n">${rs(t.accepted)}</td><td></td><td class="n">${rs(t.measured)}</td><td class="n">${rs(t.billed)}</td><td class="n">${rs(t.net)}</td><td class="n">${rs(t.paid)}</td><td colspan="2"></td></tr></tbody></table>
<div class="sign"><span>सरपंच</span><span>ग्रामसेवक / ग्रामविकास अधिकारी</span></div></div>`;
    try { printDocument('नमुना २० ख-१', html, { landscape: true }); } catch (e) { showApiError(e); }
  };

  return (
    <>
      <PageHeader
        title="कामाचे देयक (२०) ख-१"
        subtitle="नमुना क्रमांक २० — कामांचा गोषवारा"
        description="प्रत्येक कामाचा अंदाज, निविदा, मोजमाप, देयके व शिल्लक तरतूद"
        actions={data?.rows?.length > 0 && (
          <>
            <Button variant="secondary" onClick={() => exportExcel('नमुना २० गोषवारा', HEADERS, data.rows.map(cells))}>Excel</Button>
            <Button variant="secondary" icon={Printer} onClick={print}>प्रिंट</Button>
          </>
        )}
      />
      {!data ? (
        <Skeleton className="h-64 w-full" />
      ) : data.rows.length === 0 ? (
        <EmptyState title="कामांची नोंद नाही" description="'कामाचा प्रकार माहिती' मध्ये कामे भरा" />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1400px] text-sm">
              <caption className="sr-only">कामांचा गोषवारा</caption>
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>{HEADERS.map((h, k) => <th key={h} className={th([2, 5, 7, 8, 9, 10, 11].includes(k))}>{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((r) => {
                  const c = cells(r);
                  return (
                    <tr key={r.id}>
                      {c.map((x, k) => (k === 12
                        ? <td key={k} className={td}><Badge tone={/पूर्ण/.test(x) ? 'success' : /चालू|कार्यारंभ/.test(x) ? 'brand' : 'neutral'}>{x}</Badge></td>
                        : <td key={k} className={[2, 5, 7, 8, 9, 10, 11].includes(k) ? `${num} ${k === 11 && r.balance < 0 ? 'text-rose-700' : ''}` : `${td} ${k === 1 ? 'font-medium text-slate-900' : ''}`}>{x}</td>))}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-semibold text-slate-900">
                <tr>
                  <td colSpan={2} className="px-3 py-2.5">एकूण</td><td className={num}>{rs(data.totals.estimate)}</td><td /><td /><td className={num}>{rs(data.totals.accepted)}</td><td />
                  <td className={num}>{rs(data.totals.measured)}</td><td className={num}>{rs(data.totals.billed)}</td><td className={num}>{rs(data.totals.net)}</td><td className={num}>{rs(data.totals.paid)}</td><td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}

export default function N20AbstractPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
