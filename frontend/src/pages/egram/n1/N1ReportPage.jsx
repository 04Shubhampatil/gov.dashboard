import { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, Printer, Search } from 'lucide-react';
import { useGp, gpPath } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import { mastersApi } from '../../../api/masters';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Button, Card, Checkbox, EmptyState, FormField, Select, Skeleton } from '../../../components/ui';
import { exportExcel, printTable } from '../../../utils/excel';
import { showApiError } from '../../../utils/notify';
import { rs, useFinancialYears } from '../../../utils/egramPrint';

const KINDS = [
  { value: 'jama', label: 'जमा' },
  { value: 'kharch', label: 'खर्च' },
];
const HEADERS = ['अ.क्र.', 'जमा / खर्च', 'मुख्यलेखा शीर्षक', 'उपमुख्यलेखा शीर्षक', 'गतपूर्व वर्षात मिळालेली प्रत्यक्ष रक्कम', 'मागील वर्षी मिळालेली प्रत्यक्ष रक्कम', 'चालू वर्षासाठी पंचायतीची अंदाजित रक्कम', 'चालू वर्षासाठी मंजूर केलेली अंदाजित रक्कम', 'चालू वर्षातील प्रत्यक्ष', 'गट विकास अधिकारी शेरा'];
const KEYS = ['prev2Actual', 'prevActual', 'panchayatEstimate', 'approvedEstimate'];

/** अंदाजपत्रकातील विवरणपत्रक — नमुना १ statement grouped by मुख्य लेखाशीर्ष. */
function Screen() {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n1(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [funds, setFunds] = useState([]);
  const [f, setF] = useState({ financialYearId: '', kind: '', fundId: '', approvedOnly: false });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    mastersApi.options('fund-name').then((l) => setFunds(l.map((x) => ({ value: x.id, label: x.name })))).catch(() => {});
  }, []);

  const run = async () => {
    setLoading(true);
    try {
      setData(await api.report({ financialYearId: f.financialYearId || undefined, kind: f.kind || undefined, fundId: f.fundId || undefined, approvedOnly: f.approvedOnly ? 'true' : undefined }));
    } catch (err) {
      showApiError(err);
    } finally {
      setLoading(false);
    }
  };
  // opens on every year with no filter; filters narrow it when the user asks
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { run(); }, [api]);
  const fy = years.find((y) => String(y.value) === f.financialYearId)?.label || 'सर्व वर्षे';
  const title = `अंदाजपत्रकातील विवरणपत्रक ${fy} — ${gpPath(gp)}`;
  // the fund is named only when the unlisted amounts come from more than one
  const manyFunds = new Set((data?.otherActuals || []).map((o) => o.fund)).size > 1;
  const otherName = (o) => (manyFunds ? `${o.name} — ${o.fund}` : o.name);
  const flat = () => {
    const out = [];
    let i = 0;
    for (const g of data.groups) {
      for (const l of g.lines) out.push([++i, l.kindLabel, g.mukhya, `${l.account || ''}${l.status === 'rejected' ? ' (रद्द)' : ''}`, l.prev2Actual, l.prevActual, l.panchayatEstimate, l.approvedEstimate, l.actual ?? '', l.bdoRemark || '']);
      out.push(['', '', `${manyYears ? `${g.financialYear} · ` : ''}${g.mukhya || ''} — एकूण`, '', g.totals.prev2Actual, g.totals.prevActual, g.totals.panchayatEstimate, g.totals.approvedEstimate, g.totals.actual, '']);
    }
    for (const o of data.otherActuals || []) out.push(['', o.kindLabel, 'यादीत नसलेली रक्कम', otherName(o), '', '', '', '', o.amount, '']);
    return out;
  };
  // with every year listed, each block is labelled with its year
  const manyYears = new Set((data?.groups || []).map((g) => g.financialYearId)).size > 1;
  const set = (k) => (x) => setF((s) => ({ ...s, [k]: x ? String(x) : '' }));
  const cell = 'px-3 py-2 text-right tabular-nums';

  return (
    <>
      <PageHeader
        title="अंदाजपत्रकातील विवरणपत्रक"
        subtitle="नमुना क्रमांक १ — अहवाल"
        actions={
          data?.groups?.length > 0 && (
            <>
              <Button variant="secondary" icon={FileSpreadsheet} onClick={() => exportExcel('अंदाजपत्रक विवरणपत्रक', HEADERS, flat())}>Excel</Button>
              <Button variant="secondary" icon={Printer} onClick={() => { try { printTable(title, HEADERS, flat()); } catch (e) { showApiError(e); } }}>प्रिंट</Button>
            </>
          )
        }
      />
      <Card className="mb-5 p-5">
        <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <FormField id="r1-fy" label="आर्थिक वर्ष"><Select id="r1-fy" options={years} value={f.financialYearId} placeholder="सर्व वर्षे" onChange={set('financialYearId')} /></FormField>
          <FormField id="r1-kind" label="लेन-देन प्रकार"><Select id="r1-kind" options={KINDS} value={f.kind} placeholder="जमा व खर्च" onChange={set('kind')} /></FormField>
          <FormField id="r1-fund" label="फंडाचे नाव"><Select id="r1-fund" options={funds} value={f.fundId} placeholder="सर्व फंड" onChange={set('fundId')} /></FormField>
          <div className="pb-2"><Checkbox checked={f.approvedOnly} onChange={(e) => setF((s) => ({ ...s, approvedOnly: e.target ? e.target.checked : Boolean(e) }))} label="फक्त प्रमाणित नोंदी" /></div>
          <Button icon={Search} onClick={run} loading={loading}>रिपोर्ट</Button>
        </div>
      </Card>
      {loading && !data ? (
        <Skeleton className="h-64 w-full" />
      ) : !data ? (
        <EmptyState icon={Search} title="आर्थिक वर्ष निवडून 'रिपोर्ट' दाबा" />
      ) : data.groups.length === 0 ? (
        <EmptyState
          title={f.financialYearId || f.kind || f.fundId || f.approvedOnly ? 'या निवडीसाठी अंदाजपत्रक नोंदी नाहीत' : `${gp.nameMr || gp.nameEn || 'या ग्रामपंचायती'}साठी अजून अंदाजपत्रक नोंदी नाहीत`}
          description={f.financialYearId || f.kind || f.fundId || f.approvedOnly ? 'फिल्टर बदलून पहा.' : "'अंदाजपत्रक माहिती' मध्ये नोंद जोडा."}
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap gap-x-6 gap-y-1 border-b border-slate-200 px-5 py-3 text-sm text-slate-600">
            {data.groups.some((g) => g.lines.some((l) => l.status === 'rejected')) && <span className="w-full text-xs text-slate-500">रद्द केलेल्या नोंदी दाखवल्या आहेत, पण एकूण रकमेत धरलेल्या नाहीत.</span>}
            <span>एकूण अंदाजित जमा <b className="text-emerald-700">{rs(data.totals.jama.approvedEstimate)}</b></span>
            <span>एकूण अंदाजित खर्च <b className="text-amber-700">{rs(data.totals.kharch.approvedEstimate)}</b></span>
            <span>शिल्लक <b className="text-slate-900">{rs(data.totals.jama.approvedEstimate - data.totals.kharch.approvedEstimate)}</b></span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-sm">
              <caption className="sr-only">{title}</caption>
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>{HEADERS.map((h, i) => <th key={h} className={`px-3 py-2.5 font-medium ${i >= 4 && i <= 8 ? 'text-right' : ''}`}>{h}</th>)}</tr>
              </thead>
              {data.groups.map((g) => (
                <tbody key={`${g.financialYearId}-${g.kind}-${g.mukhyaId}`} className="divide-y divide-slate-100 border-t border-slate-200">
                  <tr className="bg-slate-50/60"><td colSpan={10} className="px-3 py-2 font-semibold text-slate-800">{manyYears && `${g.financialYear} · `}{g.kindLabel} · {g.mukhya || 'मुख्य लेखाशीर्ष नाही'}</td></tr>
                  {g.lines.map((l, i) => {
                    // rejected lines are listed like the old report, but not counted in any total
                    const off = l.status === 'rejected';
                    return (
                    <tr key={l.id} className={off ? 'text-slate-400' : ''} title={off ? 'रद्द केलेली नोंद — एकूण रकमेत धरलेली नाही' : undefined}>
                      <td className="px-3 py-2 text-slate-500">{i + 1}</td>
                      <td className="px-3 py-2">{l.kindLabel}</td>
                      <td className="px-3 py-2 text-slate-600">{g.mukhya}</td>
                      <td className={`px-3 py-2 font-medium ${off ? 'text-slate-400' : 'text-slate-900'}`}>
                        <span className={off ? 'line-through' : ''}>{l.account}</span>
                        {l.accountHeadNo ? <span className="ml-1 text-xs text-slate-500">({l.accountHeadNo})</span> : null}
                        {off && <span className="ml-2 rounded bg-rose-50 px-1.5 py-0.5 text-xs font-medium text-rose-700 no-underline">रद्द</span>}
                      </td>
                      {KEYS.map((k) => <td key={k} className={`${cell} ${off ? 'line-through' : ''}`}>{rs(l[k])}</td>)}
                      <td className={cell}>{l.actual === null ? '—' : rs(l.actual)}</td>
                      <td className="px-3 py-2 text-xs text-slate-600">{l.bdoRemark || ''}</td>
                    </tr>
                    );
                  })}
                  <tr className="bg-slate-50 font-semibold text-slate-900">
                    <td colSpan={4} className="px-3 py-2">{g.mukhya} — एकूण</td>
                    {KEYS.map((k) => <td key={k} className={cell}>{rs(g.totals[k])}</td>)}
                    <td className={cell}>{rs(g.totals.actual)}</td>
                    <td />
                  </tr>
                </tbody>
              ))}
              <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-semibold text-slate-900">
                {['jama', 'kharch'].filter((k) => data.totals[k].approvedEstimate || data.totals[k].panchayatEstimate).map((k) => (
                  <tr key={k}>
                    <td colSpan={4} className="px-3 py-2.5">एकूण {k === 'jama' ? 'जमा' : 'खर्च'}</td>
                    {KEYS.map((x) => <td key={x} className={cell}>{rs(data.totals[k][x])}</td>)}
                    <td className={cell}>{rs(data.totals[k].actual)}</td>
                    <td />
                  </tr>
                ))}
              </tfoot>
            </table>
          </div>
          {data.otherActuals?.length > 0 && (
            <div className="border-t border-slate-200 px-5 py-3 text-sm text-slate-600">
              <span className="mr-3 font-medium text-slate-800">वरील यादीत नसलेली प्रत्यक्ष रक्कम (एकूण रकमेत धरलेली नाही):</span>
              {data.otherActuals.map((o) => <span key={o.key} className="mr-5 inline-block">{o.kindLabel} · {otherName(o)}: <b className="text-slate-900">{rs(o.amount)}</b></span>)}
            </div>
          )}
          {data.reserves?.length > 0 && data.totals.kharch.approvedEstimate > 0 && (
            <div className="border-t border-slate-200 px-5 py-3 text-sm text-slate-600">
              <span className="mr-3 font-medium text-slate-800">मंजूर खर्चावर राखीव:</span>
              {data.reserves.map((x) => <span key={x.key} className="mr-5">{x.label} {x.pct}%: <b className="text-slate-900">{rs(x.amount)}</b></span>)}
            </div>
          )}
        </Card>
      )}
    </>
  );
}

export default function N1ReportPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
