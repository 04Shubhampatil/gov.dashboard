import { useEffect, useMemo, useState } from 'react';
import { useGp, gpPath } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Card, FormField, Select } from '../../../components/ui';
import { showApiError } from '../../../utils/notify';
import { dmy, rs, useFinancialYears } from '../../../utils/egramPrint';
import { FilterCard, ReportActions, ReportBody, num, td, th, useFunds } from '../n5/shared';

const COLS = [
  ['original', 'मूळ मंजूर अंदाज'],
  ['moveIn', 'पुनर्विनियोजनाने वाढ'],
  ['moveOut', 'पुनर्विनियोजनाने घट'],
  ['revised', 'सुधारित अंदाज'],
  ['actual', 'प्रत्यक्ष (आजपर्यंत)'],
  ['balance', 'शिल्लक तरतूद'],
];
const SIDES = [['jama', 'जमा', 'text-emerald-800'], ['kharch', 'खर्च', 'text-amber-800']];
const amt = (v) => (v < 0 ? `−${rs(-v)}` : rs(v));
const cellTone = (k, v) => (k === 'moveIn' && v ? 'text-emerald-700' : k === 'moveOut' && v ? 'text-rose-700' : k === 'balance' && v < 0 ? 'text-rose-700' : k === 'revised' ? 'font-semibold text-slate-900' : '');

function Side({ title, tone, groups, totals }) {
  let n = 0;
  return (
    <Card className="overflow-hidden">
      <div className={`border-b border-slate-200 px-5 py-3 text-sm font-semibold ${tone}`}>{title}</div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[960px] text-sm">
          <caption className="sr-only">{title}</caption>
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr><th className={th()}>अ.क्र.</th><th className={th()}>लेखाशीर्ष</th>{COLS.map(([k, l]) => <th key={k} className={th(true)}>{l}</th>)}</tr>
          </thead>
          {groups.length === 0 ? (
            <tbody><tr><td colSpan={8} className="px-3 py-6 text-center text-slate-500">अंदाजपत्रकीय नोंद नाही</td></tr></tbody>
          ) : groups.map((g) => (
            <tbody key={g.id} className="divide-y divide-slate-100 border-t border-slate-200">
              <tr className="bg-slate-50/60"><td colSpan={8} className="px-3 py-2 font-semibold text-slate-800">{g.name}</td></tr>
              {g.lines.map((l) => (
                <tr key={l.key}>
                  <td className={`${td} text-slate-500`}>{++n}</td>
                  <td className={`${td} text-slate-900`}>{l.name}{l.headNo ? <span className="ml-1 text-xs text-slate-500">({l.headNo})</span> : null}</td>
                  {COLS.map(([k]) => <td key={k} className={`${num} ${cellTone(k, l[k])}`}>{(k === 'moveIn' || k === 'moveOut') && !l[k] ? <span className="text-slate-300">—</span> : amt(l[k])}</td>)}
                </tr>
              ))}
              <tr className="bg-slate-50 font-semibold text-slate-900">
                <td colSpan={2} className="px-3 py-2">{g.name} — एकूण</td>
                {COLS.map(([k]) => <td key={k} className={num}>{amt(g.totals[k])}</td>)}
              </tr>
            </tbody>
          ))}
          <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-semibold text-slate-900">
            <tr><td colSpan={2} className="px-3 py-2.5">एकूण {title}</td>{COLS.map(([k]) => <td key={k} className={num}>{amt(totals[k])}</td>)}</tr>
          </tfoot>
        </table>
      </div>
    </Card>
  );
}

/** पुरवणी अंदाजपत्रक — नमुना २: original budget, re-appropriations, revised budget and actuals. */
function Screen() {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n2(gp.id), [gp.id]);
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
      setData(await api.supplementary({ financialYearId: f.financialYearId, fundId: f.fundId }));
    } catch (err) {
      showApiError(err);
    } finally {
      setLoading(false);
    }
  };
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v ? String(v) : '' }));
  const title = data ? `पुरवणी अंदाजपत्रक ${data.financialYear} — ${data.fund} — ${gpPath(gp)}` : '';
  const headers = ['बाजू', 'मुख्य लेखाशीर्ष', 'उप लेखाशीर्ष', ...COLS.map(([, l]) => l)];
  const flat = () => {
    const out = [];
    for (const [side, label] of SIDES) {
      for (const g of data[side]) for (const l of g.lines) out.push([label, g.name, l.name, ...COLS.map(([k]) => l[k])]);
      out.push([label, `एकूण ${label}`, '', ...COLS.map(([k]) => data.totals[side][k])]);
    }
    return out;
  };
  const empty = data && data.jama.length === 0 && data.kharch.length === 0;

  return (
    <>
      <PageHeader title="पुरवणी अंदाजपत्रक" subtitle="नमुना क्रमांक २ — अहवाल" actions={<ReportActions show={Boolean(data) && !empty} title={title} headers={headers} rows={flat} />} />
      <FilterCard onRun={run} loading={loading} disabled={!f.financialYearId || !f.fundId}>
        <FormField id="n2s-fy" label="आर्थिक वर्ष" required><Select id="n2s-fy" options={years} value={f.financialYearId} isClearable={false} onChange={set('financialYearId')} /></FormField>
        <FormField id="n2s-fund" label="योजनेचे नाव" required><Select id="n2s-fund" options={funds} value={f.fundId} onChange={set('fundId')} /></FormField>
      </FilterCard>
      <ReportBody loading={loading} data={data} empty={empty}>
        {data && (
          <>
            <div className="space-y-5">
              {SIDES.map(([side, label, tone]) => <Side key={side} title={label} tone={tone} groups={data[side]} totals={data.totals[side]} />)}
            </div>
            {data.entries.length > 0 && (
              <Card className="mt-5 overflow-hidden">
                <div className="border-b border-slate-200 px-5 py-3 text-sm font-semibold text-slate-800">पुनर्विनियोजन नोंदी ({data.entries.length})</div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[800px] text-sm">
                    <caption className="sr-only">पुनर्विनियोजन नोंदी</caption>
                    <thead className="bg-slate-50 text-left text-xs text-slate-500">
                      <tr><th className={th()}>क्र.</th><th className={th()}>दिनांक</th><th className={th()}>बाजू</th><th className={th()}>ज्या खात्यातून</th><th className={th()}>ज्या खात्यात</th><th className={th(true)}>रक्कम</th><th className={th()}>ठराव</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.entries.map((e) => (
                        <tr key={e.id}>
                          <td className={td}>{e.srNo}</td>
                          <td className={td}>{dmy(e.entryDate)}</td>
                          <td className={td}>{e.kindLabel}</td>
                          <td className={td}>{e.fromName}</td>
                          <td className={td}>{e.toName}</td>
                          <td className={num}>{rs(e.amount)}</td>
                          <td className={td}>{e.resolutionNo || '—'} · {dmy(e.resolutionDate)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
            <p className="mt-3 text-xs text-slate-500">
              {data.budgetLines === 0 ? 'या वर्षाचे नमुना १ अंदाजपत्रक नोंदलेले नाही. ' : ''}
              सुधारित अंदाज = नमुना १ मंजूर अंदाज + पुनर्विनियोजनाने वाढ − घट. हाच अंदाज नमुना ३ व ६ मध्ये वापरला जातो.
            </p>
          </>
        )}
      </ReportBody>
    </>
  );
}

export default function N2SupplementaryPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
