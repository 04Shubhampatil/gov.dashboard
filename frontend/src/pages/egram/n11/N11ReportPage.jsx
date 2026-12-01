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

const HEADERS = ['अ.क्रं.', 'मागणीदार क्र.', 'नाव', 'मागणीचे स्वरूप', 'मागणीचा क्र.', 'मागील बाकी', 'चालू रक्कम', 'एकूण मागणी', 'वसूल', 'बाकी'];
const cells = (r, i) => [i + 1, r.demandantNo, r.name, r.type, r.demandNo, r.old, r.current, r.total, r.collected, r.pending];

/** वार्षिक किरकोळ मागणी अहवाल — नमुना ११. */
function Screen() {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n11(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [types, setTypes] = useState([]);
  const [f, setF] = useState({ financialYearId: '', typeId: '' });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const cur = years.find((y) => y.isCurrent) || years[0];
    if (cur && !f.financialYearId) setF((x) => ({ ...x, financialYearId: String(cur.value) }));
  }, [years, f.financialYearId]);
  useEffect(() => {
    egramApi.master(gp.id, 'n11-types').options().then((l) => setTypes(l.map((t) => ({ value: t.id, label: t.label })))).catch(() => {});
  }, [gp.id]);

  const run = async () => {
    setLoading(true);
    try {
      setData(await api.report({ financialYearId: f.financialYearId, typeId: f.typeId || undefined }));
    } catch (err) {
      showApiError(err);
    } finally {
      setLoading(false);
    }
  };
  const fy = years.find((y) => String(y.value) === f.financialYearId)?.label || '';
  const title = `वार्षिक किरकोळ मागणी अहवाल ${fy} — ${gpPath(gp)}`;

  return (
    <>
      <PageHeader
        title="वार्षिक किरकोळ मागणी अहवाल"
        subtitle="नमुना क्रमांक ११ — अहवाल"
        actions={
          data?.rows?.length > 0 && (
            <>
              <Button variant="secondary" icon={FileSpreadsheet} onClick={() => exportExcel('किरकोळ मागणी अहवाल', HEADERS, data.rows.map(cells))}>Excel</Button>
              <Button variant="secondary" icon={Printer} onClick={() => { try { printTable(title, HEADERS, data.rows.map(cells)); } catch (e) { showApiError(e); } }}>प्रिंट</Button>
            </>
          )
        }
      />
      <Card className="mb-5 p-5">
        <div className="grid items-end gap-4 sm:grid-cols-3">
          <FormField id="k-fy" label="आर्थिक वर्ष" required>
            <Select id="k-fy" options={years} value={f.financialYearId} isClearable={false} onChange={(x) => setF((s) => ({ ...s, financialYearId: String(x) }))} />
          </FormField>
          <FormField id="k-type" label="मागणीचे स्वरूप">
            <Select id="k-type" options={types} value={f.typeId} placeholder="सर्व प्रकार" onChange={(x) => setF((s) => ({ ...s, typeId: x ? String(x) : '' }))} />
          </FormField>
          <Button icon={Search} onClick={run} loading={loading} disabled={!f.financialYearId}>रिपोर्ट</Button>
        </div>
      </Card>
      {loading && !data ? (
        <Skeleton className="h-64 w-full" />
      ) : !data ? (
        <EmptyState icon={Search} title="आर्थिक वर्ष निवडून 'रिपोर्ट' दाबा" />
      ) : data.rows.length === 0 ? (
        <EmptyState title="या वर्षासाठी किरकोळ मागणी नाही" />
      ) : (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap gap-x-6 gap-y-1 border-b border-slate-200 px-5 py-3 text-sm text-slate-600">
            <span><b className="text-slate-900">{data.rows.length}</b> मागण्या</span>
            <span>एकूण मागणी <b className="text-slate-900">{rs(data.totals.total)}</b></span>
            <span>वसूल <b className="text-emerald-700">{rs(data.totals.collected)}</b></span>
            <span>बाकी <b className="text-amber-700">{rs(data.totals.pending)}</b></span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <caption className="sr-only">{title}</caption>
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>{HEADERS.map((h, i) => <th key={h} className={`px-3 py-2.5 font-medium ${i >= 5 ? 'text-right' : ''}`}>{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((r, i) => (
                  <tr key={r.id}>
                    {cells(r, i).map((c, j) => (
                      <td key={j} className={`px-3 py-2 ${j >= 5 ? 'text-right tabular-nums' : ''} ${j === 2 ? 'font-medium text-slate-900' : ''} ${j === 9 ? 'font-semibold' : ''}`}>{j >= 5 ? rs(c) : c}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-900">
                <tr>
                  <td colSpan={5} className="px-3 py-3">एकूण</td>
                  {['old', 'current', 'total', 'collected', 'pending'].map((k) => <td key={k} className="px-3 py-3 text-right tabular-nums">{rs(data.totals[k])}</td>)}
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}

export default function N11ReportPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
