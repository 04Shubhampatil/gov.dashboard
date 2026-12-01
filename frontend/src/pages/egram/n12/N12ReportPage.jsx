import { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, Printer, Search } from 'lucide-react';
import { useGp, gpPath } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import { mastersApi } from '../../../api/masters';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Button, Card, EmptyState, FormField, Select, Skeleton, Tabs } from '../../../components/ui';
import { exportExcel, printTable } from '../../../utils/excel';
import { showApiError } from '../../../utils/notify';
import { dmy, rs, useFinancialYears } from '../../../utils/egramPrint';

/** Columns per view; each: [header, (row) => value, isMoney] */
const VIEWS = {
  all: {
    label: 'नमुना क्र १२ अहवाल',
    cols: [['व्हा. क्र.', (r) => r.voucherNo], ['खर्च दिनांक', (r) => dmy(r.expenseDate)], ['कोणास अदा केले', (r) => r.payeeName], ['खाते नाव', (r) => r.account], ['कोणत्या कारणासाठी', (r) => r.purpose], ['खर्च प्रकार', (r) => r.expenseTypeLabel], ['एकूण बिल', (r) => r.billAmount, 1], ['एकूण कपाती', (r) => r.totalDeductions, 1], ['अदा रक्कम', (r) => r.paidAmount, 1], ['अदा प्रकार', (r) => (r.chequeNo ? `${r.paymentModeLabel} ${r.chequeNo}` : r.paymentModeLabel)], ['स्थिती', (r) => (r.isCancelled ? 'रद्द' : r.isIssued ? 'काढले' : 'न काढलेले')]],
    totals: [['billAmount', 6], ['totalDeductions', 7], ['paidAmount', 8]],
  },
  deductions: {
    label: 'एकूण कपाती',
    cols: [['व्हा. क्र.', (r) => r.voucherNo], ['दिनांक', (r) => dmy(r.expenseDate)], ['कोणास अदा केले', (r) => r.payeeName], ['मूळ रक्कम', (r) => r.baseAmount, 1], ['GST', (r) => r.dedGst, 1], ['आयकर', (r) => r.dedIncomeTax, 1], ['सुरक्षा ठेव', (r) => r.dedSecurity, 1], ['लेबर सेस', (r) => r.dedLabour, 1], ['विमा', (r) => r.dedInsurance, 1], ['रॉयल्टी', (r) => r.dedRoyalty, 1], ['इतर', (r) => r.dedOther, 1], ['एकूण कपाती', (r) => r.totalDeductions, 1]],
    totals: [['baseAmount', 3], ['dedGst', 4], ['dedIncomeTax', 5], ['dedSecurity', 6], ['dedLabour', 7], ['dedInsurance', 8], ['dedRoyalty', 9], ['dedOther', 10], ['totalDeductions', 11]],
  },
  gst: {
    label: 'GST Status',
    cols: [['व्हा. क्र.', (r) => r.voucherNo], ['दिनांक', (r) => dmy(r.expenseDate)], ['कोणास अदा केले', (r) => r.payeeName], ['मूळ रक्कम', (r) => r.baseAmount, 1], ['CGST %', (r) => r.cgstPct], ['CGST', (r) => r.cgstAmount, 1], ['SGST %', (r) => r.sgstPct], ['SGST', (r) => r.sgstAmount, 1], ['एकूण बिल', (r) => r.billAmount, 1], ['GST कपात', (r) => r.dedGst, 1]],
    totals: [['baseAmount', 3], ['cgstAmount', 5], ['sgstAmount', 7], ['billAmount', 8], ['dedGst', 9]],
  },
  cheques: {
    label: 'धनादेश रजिस्टर',
    cols: [['व्हा. क्र.', (r) => r.voucherNo], ['चेक दिनांक', (r) => dmy(r.paymentDate)], ['बँक', (r) => r.bank], ['चेक बुक', (r) => r.chequeBook], ['चेक नंबर', (r) => r.chequeNo], ['कोणास अदा केले', (r) => r.payeeName], ['रक्कम', (r) => r.paidAmount, 1], ['काढले', (r) => (r.isIssued ? dmy(r.issuedDate) : '—')], ['स्थिती', (r) => (r.isCancelled ? 'रद्द' : r.isIssued ? 'काढले' : 'शिल्लक')]],
    totals: [['paidAmount', 6]],
    filter: (r) => r.paymentMode === 'cheque',
  },
};
const TABS = Object.entries(VIEWS).map(([key, v]) => ({ key, label: v.label }));

function Screen() {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n12(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [view, setView] = useState('all');
  const [funds, setFunds] = useState([]);
  const [f, setF] = useState({ financialYearId: '', fundId: '' });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    mastersApi.options('fund-name').then((l) => setFunds(l.map((x) => ({ value: x.id, label: x.name })))).catch(() => {});
  }, []);

  const run = async () => {
    setLoading(true);
    try {
      setData(await api.report({ financialYearId: f.financialYearId || undefined, fundId: f.fundId || undefined, state: 'all' }));
    } catch (err) {
      showApiError(err);
    } finally {
      setLoading(false);
    }
  };
  // opens on every year with no filter; filters narrow it when the user asks
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { run(); }, [api]);
  const V = VIEWS[view];
  const rows = data ? (V.filter ? data.rows.filter(V.filter) : data.rows) : [];
  const valid = rows.filter((r) => !r.isCancelled);
  const headers = ['अ.क्र.', ...V.cols.map((c) => c[0])];
  const cells = (r, i) => [i + 1, ...V.cols.map((c) => c[1](r) ?? '')];
  const totalOf = (key) => valid.reduce((s, r) => s + (Number(r[key]) || 0), 0);
  const fy = years.find((y) => String(y.value) === f.financialYearId)?.label || 'सर्व वर्षे';
  const title = `${V.label} ${fy} — ${gpPath(gp)}`;

  return (
    <>
      <PageHeader
        title="नमुना क्र १२ अहवाल"
        subtitle="आकस्मित खर्चाचे प्रमाणक — अहवाल"
        actions={
          rows.length > 0 && (
            <>
              <Button variant="secondary" icon={FileSpreadsheet} onClick={() => exportExcel(V.label, headers, rows.map(cells))}>Excel</Button>
              <Button variant="secondary" icon={Printer} onClick={() => { try { printTable(title, headers, rows.map(cells)); } catch (e) { showApiError(e); } }}>प्रिंट</Button>
            </>
          )
        }
      />
      <Card className="mb-5 p-5">
        <Tabs tabs={TABS} value={view} onChange={setView} className="mb-5 flex-wrap" />
        <div className="grid items-end gap-4 sm:grid-cols-3">
          <FormField id="r12-fy" label="आर्थिक वर्ष"><Select id="r12-fy" options={years} value={f.financialYearId} placeholder="सर्व वर्षे" onChange={(x) => setF((s) => ({ ...s, financialYearId: x ? String(x) : '' }))} /></FormField>
          <FormField id="r12-fund" label="फंडाचे नाव"><Select id="r12-fund" options={funds} value={f.fundId} placeholder="सर्व फंड" onChange={(x) => setF((s) => ({ ...s, fundId: x ? String(x) : '' }))} /></FormField>
          <Button icon={Search} onClick={run} loading={loading}>रिपोर्ट</Button>
        </div>
      </Card>
      {loading && !data ? (
        <Skeleton className="h-64 w-full" />
      ) : !data ? (
        <EmptyState icon={Search} title="आर्थिक वर्ष निवडून 'रिपोर्ट' दाबा" />
      ) : rows.length === 0 ? (
        <EmptyState title={view === 'cheques' ? 'चेकद्वारे अदा केलेली प्रमाणके नाहीत' : 'या वर्षासाठी प्रमाणके नाहीत'} />
      ) : (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap gap-x-6 gap-y-1 border-b border-slate-200 px-5 py-3 text-sm text-slate-600">
            <span><b className="text-slate-900">{valid.length}</b> प्रमाणके{rows.length - valid.length ? ` · ${rows.length - valid.length} रद्द` : ''}</span>
            <span>अदा रक्कम <b className="text-slate-900">{rs(totalOf('paidAmount'))}</b></span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-sm">
              <caption className="sr-only">{title}</caption>
              <thead className="bg-slate-50 text-left text-xs text-slate-500"><tr>{headers.map((h, i) => <th key={h} className={`px-3 py-2.5 font-medium ${i > 0 && V.cols[i - 1][2] ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r, i) => (
                  <tr key={r.id} className={r.isCancelled ? 'text-slate-400 line-through' : ''}>
                    {cells(r, i).map((c, j) => <td key={j} className={`px-3 py-2 ${j > 0 && V.cols[j - 1][2] ? 'text-right tabular-nums' : ''}`}>{j > 0 && V.cols[j - 1][2] ? rs(c) : c}</td>)}
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-900">
                <tr>
                  {headers.map((h, i) => {
                    const t = V.totals.find(([, idx]) => idx === i - 1);
                    return <td key={h} className={`px-3 py-3 ${t ? 'text-right tabular-nums' : ''}`}>{i === 0 ? 'एकूण' : t ? rs(totalOf(t[0])) : ''}</td>;
                  })}
                </tr>
              </tfoot>
            </table>
          </div>
          {view === 'all' && data.totals.byAccount.length > 0 && (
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

export default function N12ReportPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
