import { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, Printer, Search } from 'lucide-react';
import { useGp, gpPath } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import { mastersApi } from '../../../api/masters';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Button, Card, EmptyState, FormField, Input, Select, Skeleton, Tabs } from '../../../components/ui';
import { exportExcel, printTable } from '../../../utils/excel';
import { showApiError } from '../../../utils/notify';
import { dmy, rs, useFinancialYears } from '../../../utils/egramPrint';

const MODES = [
  { key: 'all', label: 'संपूर्ण रजिस्टर' },
  { key: 'book', label: 'बुक नंबर नुसार' },
  { key: 'date', label: 'वसूल दिनांकानुसार' },
  { key: 'no', label: 'पावती नंबर नुसार' },
];
const HEADERS = ['अ.क्र.', 'जमा दिनांक', 'बुक नं.', 'पावती नं.', 'जमा करणाऱ्याचे नाव', 'फंडाचे नाव', 'खाते नाव', 'जमा प्रकार', 'वसूल प्रकार', 'जमा रक्कम', 'स्थिती'];
const cells = (r, i) => [i + 1, dmy(r.receiptDate), r.bookNo, r.receiptNo, r.payerName, r.fund, r.account, r.jamaTypeLabel, r.paymentModeLabel, r.amount, r.isCancelled ? 'रद्द' : 'वैध'];

/** सामान्य पावती अहवाल — नमुना ७ receipts by year / fund / book / date range / receipt range. */
function Screen() {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n7(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [mode, setMode] = useState('all');
  const [funds, setFunds] = useState([]);
  const [books, setBooks] = useState([]);
  const [f, setF] = useState({ financialYearId: '', fundId: '', bookId: '', from: '', to: '', fromNo: '', toNo: '' });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    mastersApi.options('fund-name').then((l) => setFunds(l.map((x) => ({ value: x.id, label: x.name })))).catch(() => {});
  }, []);
  useEffect(() => {
    if (f.financialYearId) api.books(f.financialYearId).then(setBooks).catch(() => setBooks([]));
    else setBooks([]); // receipt books are numbered per year
  }, [api, f.financialYearId]);

  const run = async () => {
    setLoading(true);
    try {
      setData(await api.report({
        financialYearId: f.financialYearId || undefined, fundId: f.fundId || undefined, state: 'all',
        bookId: mode === 'book' || mode === 'no' ? f.bookId || undefined : undefined,
        from: mode === 'date' ? f.from || undefined : undefined, to: mode === 'date' ? f.to || undefined : undefined,
        fromNo: mode === 'no' ? f.fromNo || undefined : undefined, toNo: mode === 'no' ? f.toNo || undefined : undefined,
      }));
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
  const title = `सामान्य पावती अहवाल ${fy} — ${gpPath(gp)}`;
  const set = (k) => (x) => setF((s) => ({ ...s, [k]: x ? String(x) : '' }));
  // a book (and its receipt numbers) belongs to one year
  const need = ((mode === 'book' || mode === 'no') && !f.financialYearId) || (mode === 'book' && !f.bookId) || (mode === 'date' && (!f.from || !f.to)) || (mode === 'no' && (!f.bookId || !f.fromNo || !f.toNo));

  return (
    <>
      <PageHeader
        title="सामान्य पावती अहवाल"
        subtitle="नमुना क्रमांक ७ — अहवाल"
        actions={
          data?.rows?.length > 0 && (
            <>
              <Button variant="secondary" icon={FileSpreadsheet} onClick={() => exportExcel('सामान्य पावती अहवाल', HEADERS, data.rows.map(cells))}>Excel</Button>
              <Button variant="secondary" icon={Printer} onClick={() => { try { printTable(title, HEADERS, data.rows.map(cells)); } catch (e) { showApiError(e); } }}>प्रिंट</Button>
            </>
          )
        }
      />
      <Card className="mb-5 p-5">
        <Tabs tabs={MODES} value={mode} onChange={setMode} className="mb-5" />
        <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <FormField id="r7-fy" label="आर्थिक वर्ष" required={mode === 'book' || mode === 'no'}><Select id="r7-fy" options={years} value={f.financialYearId} placeholder="सर्व वर्षे" onChange={set('financialYearId')} /></FormField>
          <FormField id="r7-fund" label="फंडाचे नाव"><Select id="r7-fund" options={funds} value={f.fundId} placeholder="सर्व फंड" onChange={set('fundId')} /></FormField>
          {(mode === 'book' || mode === 'no') && <FormField id="r7-book" label="बुक नंबर" required><Select id="r7-book" options={books} value={f.bookId} onChange={set('bookId')} /></FormField>}
          {mode === 'date' && (
            <>
              <FormField id="r7-from" label="वसूल दिनांक पासून" required><Input id="r7-from" type="date" value={f.from} onChange={(e) => setF((s) => ({ ...s, from: e.target.value }))} /></FormField>
              <FormField id="r7-to" label="पर्यंत" required><Input id="r7-to" type="date" value={f.to} onChange={(e) => setF((s) => ({ ...s, to: e.target.value }))} /></FormField>
            </>
          )}
          {mode === 'no' && (
            <>
              <FormField id="r7-fno" label="पावती नंबर (पासून)" required><Input id="r7-fno" inputMode="numeric" value={f.fromNo} onChange={(e) => setF((s) => ({ ...s, fromNo: e.target.value.replace(/\D/g, '') }))} /></FormField>
              <FormField id="r7-tno" label="पावती नंबर (पर्यंत)" required><Input id="r7-tno" inputMode="numeric" value={f.toNo} onChange={(e) => setF((s) => ({ ...s, toNo: e.target.value.replace(/\D/g, '') }))} /></FormField>
            </>
          )}
          <Button icon={Search} onClick={run} loading={loading} disabled={need}>रिपोर्ट</Button>
        </div>
      </Card>
      {loading && !data ? (
        <Skeleton className="h-64 w-full" />
      ) : !data ? (
        <EmptyState icon={Search} title="अहवाल प्रकार निवडून 'रिपोर्ट' दाबा" />
      ) : data.rows.length === 0 ? (
        <EmptyState title="या निवडीसाठी पावत्या नाहीत" />
      ) : (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap gap-x-6 gap-y-1 border-b border-slate-200 px-5 py-3 text-sm text-slate-600">
            <span><b className="text-slate-900">{data.totals.count}</b> वैध पावत्या{data.totals.cancelled ? ` · ${data.totals.cancelled} रद्द` : ''}</span>
            <span>एकूण जमा <b className="text-slate-900">{rs(data.totals.amount)}</b></span>
            {data.totals.byFund.map((x) => <span key={x.label}>{x.label}: <b className="text-slate-900">{rs(x.amount)}</b></span>)}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-sm">
              <caption className="sr-only">{title}</caption>
              <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr>{HEADERS.map((h, i) => <th key={h} className={`px-3 py-2.5 font-medium ${i === 9 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((r, i) => (
                  <tr key={r.id} className={r.isCancelled ? 'text-slate-400 line-through' : ''}>
                    {cells(r, i).map((c, j) => <td key={j} className={`px-3 py-2 ${j === 9 ? 'text-right font-semibold tabular-nums' : ''} ${j === 4 && !r.isCancelled ? 'font-medium text-slate-900' : ''}`}>{j === 9 ? rs(c) : c}</td>)}
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-900"><tr><td colSpan={9} className="px-3 py-3">एकूण (वैध)</td><td className="px-3 py-3 text-right tabular-nums">{rs(data.totals.amount)}</td><td /></tr></tfoot>
            </table>
          </div>
          {data.totals.byAccount.length > 0 && (
            <div className="border-t border-slate-200 px-5 py-3 text-sm text-slate-600">
              <span className="mr-3 font-medium text-slate-800">खात्यानुसार:</span>
              {data.totals.byAccount.map((x) => <span key={x.label} className="mr-5">{x.label}: <b className="text-slate-900">{rs(x.amount)}</b></span>)}
            </div>
          )}
        </Card>
      )}
    </>
  );
}

export default function N7ReportPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
