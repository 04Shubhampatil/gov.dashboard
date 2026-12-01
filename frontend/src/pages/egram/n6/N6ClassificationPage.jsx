import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { useGp, gpPath } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Card, FormField, Select, Tabs } from '../../../components/ui';
import { showApiError } from '../../../utils/notify';
import { rs, useFinancialYears } from '../../../utils/egramPrint';
import { FilterCard, ReportActions, ReportBody, num, td, th, thisMonth, useFunds } from '../n5/shared';

const MODES = [
  { key: 'monthly', label: 'मासिक' },
  { key: 'yearly', label: 'वार्षिक (महिनानिहाय)' },
];
const MONTHS_MR = ['जानेवारी', 'फेब्रुवारी', 'मार्च', 'एप्रिल', 'मे', 'जून', 'जुलै', 'ऑगस्ट', 'सप्टेंबर', 'ऑक्टोबर', 'नोव्हेंबर', 'डिसेंबर'];
const SIDES = [['jama', 'जमा', 'text-emerald-800'], ['kharch', 'खर्च', 'text-amber-800']];

/** Amount with a proper minus sign; blank for zero where `blankZero`. */
export const amt = (v, blankZero) => (blankZero && !v ? '' : v < 0 ? `−${rs(-v)}` : rs(v));

/** April … March of a financial year label like "2026-27". */
export function monthsOfYear(label) {
  const y = Number(String(label || '').slice(0, 4));
  if (!y) return [];
  return Array.from({ length: 12 }, (_, i) => {
    const m = ((3 + i) % 12) + 1;
    const year = i < 9 ? y : y + 1;
    return { value: `${year}-${String(m).padStart(2, '0')}`, label: `${MONTHS_MR[m - 1]} ${year}` };
  });
}

export const MONTH_COLS = [
  ['estimate', 'मंजूर अंदाज'],
  ['previous', 'मागील महिन्यापर्यंत'],
  ['current', 'चालू महिन्यात'],
  ['total', 'एकूण (आजपर्यंत)'],
  ['remaining', 'शिल्लक तरतूद'],
];

export function MonthlyTable({ title, tone, groups, totals }) {
  let n = 0;
  const cell = (l, k) => (k === 'estimate' || k === 'remaining') && !l.hasBudget ? <span className="text-slate-400">—</span> : amt(l[k]);
  return (
    <Card className="overflow-hidden">
      <div className={`border-b border-slate-200 px-5 py-3 text-sm font-semibold ${tone}`}>{title}</div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <caption className="sr-only">{title}</caption>
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr><th className={th()}>अ.क्र.</th><th className={th()}>लेखाशीर्ष</th>{MONTH_COLS.map(([k, l]) => <th key={k} className={th(true)}>{l}</th>)}</tr>
          </thead>
          {groups.length === 0 ? (
            <tbody><tr><td colSpan={7} className="px-3 py-6 text-center text-slate-500">नोंद नाही</td></tr></tbody>
          ) : groups.map((g) => (
            <tbody key={g.id} className="divide-y divide-slate-100 border-t border-slate-200">
              <tr className={g.unmapped ? 'bg-amber-50/70' : 'bg-slate-50/60'}><td colSpan={7} className="px-3 py-2 font-semibold text-slate-800">{g.name}</td></tr>
              {g.lines.map((l) => (
                <tr key={l.key}>
                  <td className={`${td} text-slate-500`}>{++n}</td>
                  <td className={`${td} text-slate-900`}>{l.name}{l.headNo ? <span className="ml-1 text-xs text-slate-500">({l.headNo})</span> : null}</td>
                  {MONTH_COLS.map(([k]) => <td key={k} className={`${num} ${k === 'current' ? 'font-medium text-slate-900' : ''} ${k === 'remaining' && l.remaining < 0 ? 'text-rose-700' : ''}`}>{cell(l, k)}</td>)}
                </tr>
              ))}
              <tr className="bg-slate-50 font-semibold text-slate-900">
                <td colSpan={2} className="px-3 py-2">{g.name} — एकूण</td>
                {MONTH_COLS.map(([k]) => <td key={k} className={num}>{amt(g.totals[k])}</td>)}
              </tr>
            </tbody>
          ))}
          <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-semibold text-slate-900">
            <tr><td colSpan={2} className="px-3 py-2.5">एकूण {title}</td>{MONTH_COLS.map(([k]) => <td key={k} className={num}>{amt(totals[k])}</td>)}</tr>
          </tfoot>
        </table>
      </div>
    </Card>
  );
}

function YearlyTable({ title, tone, groups, totals, months }) {
  let n = 0;
  const cols = months.length + 4;
  return (
    <Card className="overflow-hidden">
      <div className={`border-b border-slate-200 px-5 py-3 text-sm font-semibold ${tone}`}>{title}</div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1700px] text-sm">
          <caption className="sr-only">{title}</caption>
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>
              <th className={th()}>अ.क्र.</th>
              <th className={`${th()} sticky left-0 bg-slate-50`}>लेखाशीर्ष</th>
              <th className={th(true)}>मंजूर अंदाज</th>
              {months.map((m) => <th key={m.key} className={th(true)}>{m.label.split(' ')[0]}</th>)}
              <th className={th(true)}>एकूण</th>
            </tr>
          </thead>
          {groups.length === 0 ? (
            <tbody><tr><td colSpan={cols} className="px-3 py-6 text-center text-slate-500">नोंद नाही</td></tr></tbody>
          ) : groups.map((g) => (
            <tbody key={g.id} className="divide-y divide-slate-100 border-t border-slate-200">
              <tr className={g.unmapped ? 'bg-amber-50/70' : 'bg-slate-50/60'}><td colSpan={cols} className="px-3 py-2 font-semibold text-slate-800">{g.name}</td></tr>
              {g.lines.map((l) => (
                <tr key={l.key}>
                  <td className={`${td} text-slate-500`}>{++n}</td>
                  <td className={`${td} sticky left-0 bg-white text-slate-900`}>{l.name}</td>
                  <td className={num}>{l.hasBudget ? amt(l.estimate) : <span className="text-slate-400">—</span>}</td>
                  {l.months.map((v, i) => <td key={months[i].key} className={num}>{amt(v, true)}</td>)}
                  <td className={`${num} font-semibold text-slate-900`}>{amt(l.total)}</td>
                </tr>
              ))}
              <tr className="bg-slate-50 font-semibold text-slate-900">
                <td colSpan={2} className="sticky left-0 bg-slate-50 px-3 py-2">{g.name} — एकूण</td>
                <td className={num}>{amt(g.totals.estimate)}</td>
                {g.totals.months.map((v, i) => <td key={months[i].key} className={num}>{amt(v, true)}</td>)}
                <td className={num}>{amt(g.totals.total)}</td>
              </tr>
            </tbody>
          ))}
          <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-semibold text-slate-900">
            <tr>
              <td colSpan={2} className="sticky left-0 bg-slate-100 px-3 py-2.5">एकूण {title}</td>
              <td className={num}>{amt(totals.estimate)}</td>
              {totals.months.map((v, i) => <td key={months[i].key} className={num}>{amt(v)}</td>)}
              <td className={num}>{amt(totals.total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Card>
  );
}

/** नमुना ६ — जमा-खर्चाचे वर्गीकरण (monthly progressive, or the year month by month). */
function Screen() {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n6(gp.id), [gp.id]);
  const years = useFinancialYears();
  const funds = useFunds();
  const [mode, setMode] = useState('monthly');
  const [f, setF] = useState({ financialYearId: '', fundId: '', month: '' });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const fyLabel = years.find((y) => String(y.value) === f.financialYearId)?.label;
  const months = useMemo(() => monthsOfYear(fyLabel), [fyLabel]);
  useEffect(() => {
    const cur = years.find((y) => y.isCurrent) || years[0];
    if (cur && !f.financialYearId) setF((x) => ({ ...x, financialYearId: String(cur.value) }));
  }, [years, f.financialYearId]);
  // keep the month inside the chosen year (default: this month, else April)
  useEffect(() => {
    if (!months.length || months.some((m) => m.value === f.month)) return;
    setF((x) => ({ ...x, month: (months.find((m) => m.value === thisMonth()) || months[0]).value }));
  }, [months, f.month]);
  // clear the old report in the same update as the tab switch, so a yearly table never renders monthly data
  const switchMode = (m) => { setData(null); setMode(m); };

  const run = async () => {
    setLoading(true);
    try {
      setData(mode === 'monthly'
        ? await api.monthly({ financialYearId: f.financialYearId, fundId: f.fundId, month: f.month })
        : await api.yearly({ financialYearId: f.financialYearId, fundId: f.fundId }));
    } catch (err) {
      showApiError(err);
    } finally {
      setLoading(false);
    }
  };
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v ? String(v) : '' }));
  const title = data ? `जमा-खर्चाचे वर्गीकरण ${mode === 'monthly' ? data.monthLabel : data.financialYear} — ${data.fund} — ${gpPath(gp)}` : '';
  const headers = mode === 'monthly'
    ? ['बाजू', 'मुख्य लेखाशीर्ष', 'उप लेखाशीर्ष', ...MONTH_COLS.map(([, l]) => l)]
    : ['बाजू', 'मुख्य लेखाशीर्ष', 'उप लेखाशीर्ष', 'मंजूर अंदाज', ...(data?.months || []).map((m) => m.label), 'एकूण'];
  const flat = () => {
    const out = [];
    for (const [side, label] of SIDES) {
      for (const g of data[side]) {
        for (const l of g.lines) {
          out.push(mode === 'monthly'
            ? [label, g.name, l.name, l.hasBudget ? l.estimate : '', l.previous, l.current, l.total, l.remaining ?? '']
            : [label, g.name, l.name, l.hasBudget ? l.estimate : '', ...l.months, l.total]);
        }
      }
      const t = data.totals[side];
      out.push(mode === 'monthly' ? [label, `एकूण ${label}`, '', t.estimate, t.previous, t.current, t.total, t.remaining] : [label, `एकूण ${label}`, '', t.estimate, ...t.months, t.total]);
    }
    return out;
  };
  const empty = data && data.jama.length === 0 && data.kharch.length === 0;

  return (
    <>
      <PageHeader title="जमा-खर्चाचे वर्गीकरण" subtitle="नमुना क्रमांक ६ — अहवाल" actions={<ReportActions show={Boolean(data) && !empty} title={title} headers={headers} rows={flat} />} />
      <Tabs tabs={MODES} value={mode} onChange={switchMode} className="mb-5" />
      <FilterCard onRun={run} loading={loading} disabled={!f.financialYearId || !f.fundId || (mode === 'monthly' && !f.month)}>
        <FormField id="n6-fy" label="आर्थिक वर्ष" required><Select id="n6-fy" options={years} value={f.financialYearId} isClearable={false} onChange={set('financialYearId')} /></FormField>
        <FormField id="n6-fund" label="फंडाचे नाव" required><Select id="n6-fund" options={funds} value={f.fundId} onChange={set('fundId')} /></FormField>
        {mode === 'monthly' && (
          <FormField id="n6-month" label="महिना" required><Select id="n6-month" options={months} value={f.month} isClearable={false} onChange={set('month')} /></FormField>
        )}
      </FilterCard>
      <ReportBody loading={loading} data={data} empty={empty}>
        {data && (
          <>
            {data.unmappedHeads.length > 0 && (
              <Card className="mb-4 flex items-start gap-3 border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <p>
                  {data.unmappedHeads.join(', ')} — या करांचे वसूल खाते ठरवलेले नाही, म्हणून ते "खाते न ठरवलेली जमा" खाली दाखवले आहेत.{' '}
                  <Link to="/gp/n8/collection-accounts" className="font-medium underline">वसूल खाते ठरवा</Link>
                </p>
              </Card>
            )}
            <div className="space-y-5">
              {SIDES.map(([side, label, tone]) => (mode === 'monthly'
                ? <MonthlyTable key={side} title={label} tone={tone} groups={data[side]} totals={data.totals[side]} />
                : <YearlyTable key={side} title={label} tone={tone} groups={data[side]} totals={data.totals[side]} months={data.months} />))}
            </div>
            {mode === 'yearly' && (
              <Card className="mt-5 overflow-x-auto p-0">
                <table className="w-full min-w-[1100px] text-sm">
                  <caption className="sr-only">महिनानिहाय जमा − खर्च</caption>
                  <tbody>
                    <tr className="font-semibold text-slate-900">
                      <td className="px-3 py-2.5">जमा − खर्च</td>
                      {data.totals.net.map((v, i) => <td key={data.months[i].key} className={`${num} ${v < 0 ? 'text-rose-700' : ''}`}><span className="block text-[11px] font-normal text-slate-500">{data.months[i].label.split(' ')[0]}</span>{amt(v)}</td>)}
                    </tr>
                  </tbody>
                </table>
              </Card>
            )}
            <p className="mt-3 text-xs text-slate-500">
              {data.budgetLines === 0 ? 'या वर्षाचे नमुना १ अंदाजपत्रक नोंदलेले नाही — मंजूर अंदाज रिकामा आहे. ' : ''}
              वर्गीकरण नमुना ३ प्रमाणे: नमुना ७, १० व ११ पावत्या (जमा) व दिलेली नमुना १२ प्रमाणके (खर्च).
            </p>
          </>
        )}
      </ReportBody>
    </>
  );
}

export default function N6ClassificationPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
