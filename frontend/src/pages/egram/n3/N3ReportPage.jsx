import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { useGp, gpPath } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Card, FormField, Select } from '../../../components/ui';
import { showApiError } from '../../../utils/notify';
import { rs, useFinancialYears } from '../../../utils/egramPrint';
import { BalanceStrip, FilterCard, ReportActions, ReportBody, num, td, th, useFunds } from '../n5/shared';

const HEADERS = ['अ.क्र.', 'बाजू', 'मुख्य लेखाशीर्ष', 'उप लेखाशीर्ष', 'मंजूर अंदाज', 'प्रत्यक्ष रक्कम', 'फरक (प्रत्यक्ष − अंदाज)'];

/** Amount with a proper minus sign (rs() would print ₹-30.00). */
const amt = (v) => (v < 0 ? `−${rs(-v)}` : rs(v));

function Diff({ v }) {
  if (!v) return <span className="text-slate-400">{rs(0)}</span>;
  return <span className={v > 0 ? 'text-emerald-700' : 'text-rose-700'}>{v > 0 ? '+' : '−'}{rs(Math.abs(v))}</span>;
}

/** One side (जमा or खर्च) of the statement, grouped by मुख्य लेखाशीर्ष, with the balance rows under it. */
function Side({ title, groups, totals, balanceLabel, balance, grand, tone }) {
  let n = 0;
  return (
    <Card className="overflow-hidden">
      <div className={`border-b border-slate-200 px-5 py-3 text-sm font-semibold ${tone}`}>{title}</div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <caption className="sr-only">{title}</caption>
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className={th()}>अ.क्र.</th>
              <th className={th()}>लेखाशीर्ष</th>
              <th className={th(true)}>मंजूर अंदाज</th>
              <th className={th(true)}>प्रत्यक्ष रक्कम</th>
              <th className={th(true)}>फरक</th>
            </tr>
          </thead>
          {groups.length === 0 ? (
            <tbody><tr><td colSpan={5} className="px-3 py-6 text-center text-slate-500">या वर्षात नोंद नाही</td></tr></tbody>
          ) : groups.map((g) => (
            <tbody key={g.id} className="divide-y divide-slate-100 border-t border-slate-200">
              <tr className={g.unmapped ? 'bg-amber-50/70' : 'bg-slate-50/60'}>
                <td colSpan={5} className="px-3 py-2 font-semibold text-slate-800">{g.name}</td>
              </tr>
              {g.lines.map((l) => (
                <tr key={l.key}>
                  <td className={`${td} text-slate-500`}>{++n}</td>
                  <td className={`${td} text-slate-900`}>
                    {l.name}
                    {l.headNo ? <span className="ml-1 text-xs text-slate-500">({l.headNo})</span> : null}
                  </td>
                  <td className={num}>{l.hasBudget ? rs(l.estimate) : <span className="text-slate-400">—</span>}</td>
                  <td className={`${num} font-medium text-slate-900`}>{amt(l.actual)}</td>
                  <td className={num}>{l.hasBudget ? <Diff v={l.difference} /> : <span className="text-slate-400">—</span>}</td>
                </tr>
              ))}
              <tr className="bg-slate-50 font-semibold text-slate-900">
                <td colSpan={2} className="px-3 py-2">{g.name} — एकूण</td>
                <td className={num}>{rs(g.totals.estimate)}</td>
                <td className={num}>{amt(g.totals.actual)}</td>
                <td className={num}><Diff v={g.totals.difference} /></td>
              </tr>
            </tbody>
          ))}
          <tfoot className="border-t-2 border-slate-300 bg-slate-100 text-slate-900">
            <tr className="font-semibold">
              <td colSpan={2} className="px-3 py-2.5">एकूण {title}</td>
              <td className={num}>{rs(totals.estimate)}</td>
              <td className={num}>{amt(totals.actual)}</td>
              <td className={num}><Diff v={totals.difference} /></td>
            </tr>
            <tr>
              <td colSpan={2} className="px-3 py-2">{balanceLabel} <span className="text-xs text-slate-500">(रोख {rs(balance.cash)} · बँक {rs(balance.bank)})</span></td>
              <td />
              <td className={num}>{rs(balance.total)}</td>
              <td />
            </tr>
            <tr className="font-bold">
              <td colSpan={2} className="px-3 py-2.5">एकूण</td>
              <td />
              <td className={num}>{rs(grand)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </Card>
  );
}

/** नमुना ३ — ग्रामपंचायतीचे वार्षिक जमा-खर्च विवरण. */
function Screen() {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n3(gp.id), [gp.id]);
  const years = useFinancialYears();
  const funds = useFunds();
  const [f, setF] = useState({ financialYearId: '', fundId: '' });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const cur = years.find((y) => y.isCurrent) || years[0];
    if (cur && !f.financialYearId) setF((x) => ({ ...x, financialYearId: String(cur.value) }));
  }, [years, f.financialYearId]);

  const run = async () => {
    setLoading(true);
    try {
      setData(await api.report({ financialYearId: f.financialYearId, fundId: f.fundId }));
    } catch (err) {
      showApiError(err);
    } finally {
      setLoading(false);
    }
  };
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v ? String(v) : '' }));
  const title = data ? `वार्षिक जमा खर्च ${data.financialYear} — ${data.fund} — ${gpPath(gp)}` : '';
  const flat = () => {
    const out = [];
    let i = 0;
    for (const [side, label] of [['jama', 'जमा'], ['kharch', 'खर्च']]) {
      for (const g of data[side]) for (const l of g.lines) out.push([++i, label, g.name, l.name, l.hasBudget ? l.estimate : '', l.actual, l.hasBudget ? l.difference : '']);
      out.push(['', label, `एकूण ${label}`, '', data.totals[side].estimate, data.totals[side].actual, data.totals[side].difference]);
    }
    out.push(['', 'जमा', 'प्रारंभीची शिल्लक', '', '', data.opening.total, '']);
    out.push(['', 'खर्च', 'अखेरची शिल्लक', '', '', data.closing.total, '']);
    out.push(['', '', 'एकूण (जमा + प्रारंभीची शिल्लक)', '', '', data.grand.jama, '']);
    out.push(['', '', 'एकूण (खर्च + अखेरची शिल्लक)', '', '', data.grand.kharch, '']);
    return out;
  };
  const empty = data && data.jama.length === 0 && data.kharch.length === 0 && !data.opening.total;

  return (
    <>
      <PageHeader title="वार्षिक जमा खर्च" subtitle="नमुना क्रमांक ३ — अहवाल" actions={<ReportActions show={Boolean(data) && !empty} title={title} headers={HEADERS} rows={flat} />} />
      <FilterCard onRun={run} loading={loading} disabled={!f.financialYearId || !f.fundId}>
        <FormField id="n3-fy" label="आर्थिक वर्ष" required><Select id="n3-fy" options={years} value={f.financialYearId} isClearable={false} onChange={set('financialYearId')} /></FormField>
        <FormField id="n3-fund" label="फंडाचे नाव" required><Select id="n3-fund" options={funds} value={f.fundId} onChange={set('fundId')} /></FormField>
      </FilterCard>
      <ReportBody loading={loading} data={data} empty={empty}>
        {data && (
          <>
            <BalanceStrip items={[
              { label: 'प्रारंभीची शिल्लक', ...data.opening },
              { label: 'एकूण जमा', total: data.totals.jama.actual, tone: 'border-emerald-200' },
              { label: 'एकूण खर्च', total: data.totals.kharch.actual, tone: 'border-amber-200' },
              { label: 'अखेरची शिल्लक', ...data.closing, tone: 'border-brand-200' },
            ]} />
            {data.unmappedHeads.length > 0 && (
              <Card className="mt-4 flex items-start gap-3 border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <p>
                  {data.unmappedHeads.join(', ')} — या करांचे वसूल खाते ठरवलेले नाही, म्हणून ते "खाते न ठरवलेली जमा" खाली दाखवले आहेत.{' '}
                  <Link to="/gp/n8/collection-accounts" className="font-medium underline">वसूल खाते ठरवा</Link>
                </p>
              </Card>
            )}
            {data.budgetLines === 0 && (
              <p className="mt-3 text-xs text-slate-500">या वर्षाचे नमुना १ अंदाजपत्रक नोंदलेले नाही — मंजूर अंदाज रिकामा आहे.</p>
            )}
            <div className="mt-5 grid gap-5 xl:grid-cols-2">
              <Side title="जमा" tone="text-emerald-800" groups={data.jama} totals={data.totals.jama} balanceLabel="प्रारंभीची शिल्लक" balance={data.opening} grand={data.grand.jama} />
              <Side title="खर्च" tone="text-amber-800" groups={data.kharch} totals={data.totals.kharch} balanceLabel="अखेरची शिल्लक" balance={data.closing} grand={data.grand.kharch} />
            </div>
            <p className="mt-3 text-xs text-slate-500">
              प्रत्यक्ष रक्कम: नमुना ७, १० व ११ पावत्या (जमा) व दिलेली नमुना १२ प्रमाणके (खर्च), आर्थिक वर्षाच्या दिनांकांनुसार. अखेरची शिल्लक नमुना ५ रोकड वहीप्रमाणे.
            </p>
          </>
        )}
      </ReportBody>
    </>
  );
}

export default function N3ReportPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
