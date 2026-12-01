import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useGp, gpPath } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Card, FormField, Select } from '../../../components/ui';
import { showApiError } from '../../../utils/notify';
import { rs, useFinancialYears } from '../../../utils/egramPrint';
import { BalanceStrip, FilterCard, ReportActions, ReportBody, thisMonth, useFunds } from '../n5/shared';
import { MONTH_COLS, MonthlyTable, monthsOfYear } from '../n6/N6ClassificationPage';

const SIDES = [['jama', 'नमुना २६-क — मासिक जमा विवरण', 'text-emerald-800', 'जमा'], ['kharch', 'नमुना २६-ख — मासिक खर्च विवरण', 'text-amber-800', 'खर्च']];

/** नमुना २६ — मासिक जमा (क) व खर्च (ख) विवरण: classified heads against the budget, with the रोकड वही balances. */
function Screen() {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n26(gp.id), [gp.id]);
  const years = useFinancialYears();
  const funds = useFunds();
  const [f, setF] = useState({ financialYearId: '', fundId: '', month: '' });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const fyLabel = years.find((y) => String(y.value) === f.financialYearId)?.label;
  const months = useMemo(() => monthsOfYear(fyLabel), [fyLabel]);
  useEffect(() => {
    const cur = years.find((y) => y.isCurrent) || years[0];
    if (cur && !f.financialYearId) setF((x) => ({ ...x, financialYearId: String(cur.value) }));
  }, [years, f.financialYearId]);
  useEffect(() => {
    if (!months.length || months.some((m) => m.value === f.month)) return;
    setF((x) => ({ ...x, month: (months.find((m) => m.value === thisMonth()) || months[0]).value }));
  }, [months, f.month]);

  const run = async () => {
    setLoading(true);
    try {
      setData(await api.statement({ financialYearId: f.financialYearId, fundId: f.fundId, month: f.month }));
    } catch (err) {
      showApiError(err);
    } finally {
      setLoading(false);
    }
  };
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v ? String(v) : '' }));
  const title = data ? `नमुना २६ — मासिक जमा व खर्च विवरण ${data.monthLabel} — ${data.fund} — ${gpPath(gp)}` : '';
  const headers = ['विवरण', 'मुख्य लेखाशीर्ष', 'उप लेखाशीर्ष', ...MONTH_COLS.map(([, l]) => l)];
  const flat = () => {
    const cb = data.cashbook;
    const out = [['सुरुवातीची शिल्लक', `रोख ${cb.opening.cash} · बँक ${cb.opening.bank}`, '', '', '', '', cb.opening.total, '']];
    for (const [side, , , short] of SIDES) {
      for (const g of data[side]) for (const l of g.lines) out.push([short, g.name, l.name, l.hasBudget ? l.estimate : '', l.previous, l.current, l.total, l.remaining ?? '']);
      const t = data.totals[side];
      out.push([short, `एकूण ${short}`, '', t.estimate, t.previous, t.current, t.total, t.remaining]);
    }
    out.push(['अखेरची शिल्लक', `रोख ${cb.closing.cash} · बँक ${cb.closing.bank}`, '', '', '', '', cb.closing.total, '']);
    return out;
  };
  const empty = data && data.jama.length === 0 && data.kharch.length === 0 && !data.cashbook.opening.total;
  const cb = data?.cashbook;

  return (
    <>
      <PageHeader
        title="मासिक जमा व खर्च विवरण"
        subtitle="नमुना क्रमांक २६ (क व ख)"
        description="पंचायत समितीस पाठवायचे मासिक विवरण — लेखाशीर्षनिहाय मंजूर अंदाज, मागील महिन्यापर्यंत, चालू महिन्यात, एकूण व शिल्लक तरतूद, आणि रोकड वहीतील सुरुवातीची व अखेरची शिल्लक"
        actions={<ReportActions show={Boolean(data) && !empty} title={title} headers={headers} rows={flat} />}
      />
      <FilterCard onRun={run} loading={loading} disabled={!f.financialYearId || !f.fundId || !f.month}>
        <FormField id="n26-fy" label="आर्थिक वर्ष" required><Select id="n26-fy" options={years} value={f.financialYearId} isClearable={false} onChange={set('financialYearId')} /></FormField>
        <FormField id="n26-fund" label="फंडाचे नाव" required><Select id="n26-fund" options={funds} value={f.fundId} onChange={set('fundId')} /></FormField>
        <FormField id="n26-month" label="महिना" required><Select id="n26-month" options={months} value={f.month} isClearable={false} onChange={set('month')} /></FormField>
      </FilterCard>
      <ReportBody loading={loading} data={data} empty={empty}>
        {data && (
          <>
            <BalanceStrip
              items={[
                { label: 'महिन्याच्या सुरुवातीची शिल्लक', ...cb.opening },
                { label: 'महिन्यातील जमा (रोकड वही)', total: cb.receipts, tone: 'border-emerald-200' },
                { label: 'महिन्यातील खर्च (रोकड वही)', total: cb.payments, tone: 'border-amber-200' },
                { label: 'महिन्याअखेरची शिल्लक', ...cb.closing },
              ]}
            />
            {cb.agrees ? (
              <p className="mt-3 flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 className="size-4" aria-hidden="true" />लेखाशीर्षनिहाय जमा व खर्चाची बेरीज रोकड वहीशी जुळते.</p>
            ) : (
              <Card className="mt-3 flex items-start gap-3 border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <p>रोकड वही व वर्गीकरण यात फरक आहे — जमा {rs(cb.difference.jama)}, खर्च {rs(cb.difference.kharch)}. खाते न ठरवलेल्या नोंदी तपासा.</p>
              </Card>
            )}
            {data.unmappedHeads.length > 0 && (
              <Card className="mt-3 flex items-start gap-3 border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <p>
                  {data.unmappedHeads.join(', ')} — या करांचे वसूल खाते ठरवलेले नाही.{' '}
                  <Link to="/gp/n8/collection-accounts" className="font-medium underline">वसूल खाते ठरवा</Link>
                </p>
              </Card>
            )}
            <div className="mt-5 space-y-5">
              {SIDES.map(([side, label, tone]) => <MonthlyTable key={side} title={label} tone={tone} groups={data[side]} totals={data.totals[side]} />)}
            </div>
            <p className="mt-3 text-xs text-slate-500">
              {data.budgetLines === 0 ? 'या वर्षाचे नमुना १ अंदाजपत्रक नोंदलेले नाही — मंजूर अंदाज रिकामा आहे. ' : ''}
              वर्गीकरण नमुना ३ / ६ प्रमाणे; शिल्लक नमुना ५ रोकड वहीप्रमाणे.
            </p>
          </>
        )}
      </ReportBody>
    </>
  );
}

export default function N26StatementPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
