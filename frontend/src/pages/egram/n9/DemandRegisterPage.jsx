import { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, Printer, Search } from 'lucide-react';
import { useGp, gpPath } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Button, Card, EmptyState, FormField, Select, Skeleton } from '../../../components/ui';
import { exportExcel, printTable } from '../../../utils/excel';
import { showApiError } from '../../../utils/notify';
import { rs, useFinancialYears } from '../../../utils/egramPrint';

const HEAD_SHORT = { building: 'इमारत', health: 'आरोग्य', light: 'दिवाबत्ती', water: 'पाणीपट्टी', open_land: 'पडसर' };

/**
 * नमुना ९ — वार्षिक कर मागणी व वसुली यादी (arrears=false) or कर थकबाकी यादी (arrears=true).
 * Per property: demand, collected and balance of every head.
 */
function Screen({ arrears }) {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n9(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [opts, setOpts] = useState({ wards: [], roads: [] });
  const [f, setF] = useState({ financialYearId: '', wardId: '', roadId: '' });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const cur = years.find((y) => y.isCurrent) || years[0];
    if (cur && !f.financialYearId) setF((x) => ({ ...x, financialYearId: String(cur.value) }));
  }, [years, f.financialYearId]);
  useEffect(() => {
    egramApi.properties(gp.id).options().then(setOpts).catch(() => {});
  }, [gp.id]);
  useEffect(() => setData(null), [arrears]);

  const run = async () => {
    setLoading(true);
    try {
      setData(await api.register({ financialYearId: f.financialYearId, wardId: f.wardId || undefined, roadId: f.roadId || undefined, arrearsOnly: arrears ? 'true' : undefined }));
    } catch (err) {
      showApiError(err);
    } finally {
      setLoading(false);
    }
  };

  const fy = years.find((y) => String(y.value) === f.financialYearId)?.label || '';
  const title = `${arrears ? 'कर थकबाकी यादी' : 'वार्षिक कर मागणी व वसुली यादी'} ${fy} — ${gpPath(gp)}`;
  const headers = ['अ.क्रं.', 'मि. नं.', 'वॉर्ड', 'कर देणाऱ्याचे नाव', ...Object.values(HEAD_SHORT).flatMap((h) => [`${h} मागणी`, `${h} वसूल`, `${h} बाकी`]), 'दंड/नोटीस', 'सूट', 'एकूण मागणी', 'एकूण वसूल', 'एकूण बाकी'];
  const cells = (r, i) => [
    i + 1, r.propertyNo, r.ward, r.owner,
    ...r.heads.flatMap((h) => [h.total, h.collectedOld + h.collectedCurrent, h.pending]),
    r.penaltyOld.amount + r.penaltyCurrent.amount + r.noticeFee.amount, r.discount.amount, r.total, r.collected, r.pending,
  ];
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v ? String(v) : '' }));

  return (
    <>
      <PageHeader
        title={arrears ? 'कर थकबाकी यादी' : 'वार्षिक कर मागणी व वसुली यादी'}
        subtitle="नमुना क्रमांक ९ — अहवाल"
        description={arrears ? 'ज्या मालमत्तांवर कर बाकी आहे त्यांची यादी' : 'प्रत्येक मालमत्तेची करनिहाय मागणी, वसुली व बाकी'}
        actions={
          data?.rows?.length > 0 && (
            <>
              <Button variant="secondary" icon={FileSpreadsheet} onClick={() => exportExcel(arrears ? 'कर थकबाकी यादी' : 'कर मागणी व वसुली', headers, data.rows.map(cells))}>Excel</Button>
              <Button variant="secondary" icon={Printer} onClick={() => { try { printTable(title, headers, data.rows.map(cells)); } catch (e) { showApiError(e); } }}>प्रिंट</Button>
            </>
          )
        }
      />
      <Card className="mb-5 p-5">
        <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <FormField id="r-fy" label="आर्थिक वर्ष" required>
            <Select id="r-fy" options={years} value={f.financialYearId} isClearable={false} onChange={set('financialYearId')} />
          </FormField>
          <FormField id="r-ward" label="वॉर्ड">
            <Select id="r-ward" options={opts.wards} value={f.wardId} onChange={set('wardId')} placeholder="सर्व वॉर्ड" />
          </FormField>
          <FormField id="r-road" label="रस्ता">
            <Select id="r-road" options={opts.roads} value={f.roadId} onChange={set('roadId')} placeholder="सर्व रस्ते" />
          </FormField>
          <Button icon={Search} onClick={run} loading={loading} disabled={!f.financialYearId}>रिपोर्ट</Button>
        </div>
      </Card>

      {loading && !data ? (
        <Skeleton className="h-64 w-full" />
      ) : !data ? (
        <EmptyState icon={Search} title="आर्थिक वर्ष निवडून 'रिपोर्ट' दाबा" />
      ) : data.rows.length === 0 ? (
        <EmptyState title={arrears ? 'कोणत्याही मालमत्तेवर थकबाकी नाही' : 'या वर्षासाठी कर मागणी नाही'} description={arrears ? undefined : 'आधी नमुना ९ — वार्षिक कर मागणी तयार करा.'} />
      ) : (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap gap-x-6 gap-y-1 border-b border-slate-200 px-5 py-3 text-sm text-slate-600">
            <span><b className="text-slate-900">{data.rows.length}</b> मालमत्ता</span>
            <span>एकूण मागणी <b className="text-slate-900">{rs(data.totals.total)}</b></span>
            <span>वसूल <b className="text-emerald-700">{rs(data.totals.collected)}</b></span>
            <span>बाकी <b className="text-amber-700">{rs(data.totals.pending)}</b></span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-sm">
              <caption className="sr-only">{title}</caption>
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th rowSpan={2} className="px-3 py-2 text-left font-medium">मि. नं.</th>
                  <th rowSpan={2} className="px-3 py-2 text-left font-medium">कर देणाऱ्याचे नाव</th>
                  {Object.values(HEAD_SHORT).map((h) => (
                    <th key={h} colSpan={2} className="border-l border-slate-200 px-3 py-1.5 text-center font-medium">{h}</th>
                  ))}
                  <th colSpan={3} className="border-l border-slate-200 px-3 py-1.5 text-center font-medium">एकूण</th>
                </tr>
                <tr>
                  {Object.keys(HEAD_SHORT).map((k) => (
                    <th key={k} colSpan={2} className="border-l border-slate-200 px-3 py-1 text-center font-normal">मागणी / बाकी</th>
                  ))}
                  <th className="border-l border-slate-200 px-3 py-1 text-right font-normal">मागणी</th>
                  <th className="px-3 py-1 text-right font-normal">वसूल</th>
                  <th className="px-3 py-1 text-right font-normal">बाकी</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2 font-semibold text-slate-900">{r.propertyNo}</td>
                    <td className="px-3 py-2"><span className="font-medium text-slate-900">{r.owner}</span><span className="block text-xs text-slate-500">{r.ward}</span></td>
                    {r.heads.map((h) => (
                      <td key={h.key} colSpan={2} className="border-l border-slate-100 px-3 py-2 text-center text-xs tabular-nums">
                        {rs(h.total)}
                        <span className={`block ${h.pending > 0 ? 'text-amber-700' : 'text-slate-400'}`}>{rs(h.pending)}</span>
                      </td>
                    ))}
                    <td className="border-l border-slate-100 px-3 py-2 text-right tabular-nums">{rs(r.total)}</td>
                    <td className="px-3 py-2 text-right text-emerald-700 tabular-nums">{rs(r.collected)}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{rs(r.pending)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">
                <tr>
                  <td colSpan={2} className="px-3 py-3">एकूण</td>
                  {data.totals.heads.map((h) => (
                    <td key={h.key} colSpan={2} className="border-l border-slate-200 px-3 py-3 text-center text-xs tabular-nums">
                      {rs(h.total)}
                      <span className="block font-normal text-amber-700">{rs(h.pending)}</span>
                    </td>
                  ))}
                  <td className="border-l border-slate-200 px-3 py-3 text-right tabular-nums">{rs(data.totals.total)}</td>
                  <td className="px-3 py-3 text-right text-emerald-700 tabular-nums">{rs(data.totals.collected)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{rs(data.totals.pending)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}

export default function DemandRegisterPage({ arrears = false }) {
  return (
    <RequireGp>
      <Screen arrears={arrears} />
    </RequireGp>
  );
}
