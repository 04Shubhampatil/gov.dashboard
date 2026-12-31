import { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, Printer } from 'lucide-react';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import ReportTable, { Figures } from '../../../components/egram/ReportTable';
import { Button, Card, EmptyState, FormField, Select, Skeleton, Tabs } from '../../../components/ui';
import { exportExcel } from '../../../utils/excel';
import { showApiError } from '../../../utils/notify';
import { printDocument, rs, tableHtml, useFinancialYears } from '../../../utils/egramPrint';

const HEADS = ['मालमत्ता क्र.', 'वॉर्ड', 'मालमत्ता धारक', { label: 'नमुना ८ कर', n: true }, { label: 'नमुना ९ चालू मागणी', n: true }, { label: 'फरक', n: true }, 'कारण'];
const cells = (r, money) => [r.propertyNo, r.ward, r.owner, r.n8 === null ? '—' : money(r.n8), r.n9 === null ? '—' : money(r.n9), money(r.diff), r.reason || 'जुळते'];

/** नमुना ८ मधील कर and the year's नमुना ९ demand compared, property by property. */
function Screen() {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.changes(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [fy, setFy] = useState('');
  const [only, setOnly] = useState('diff');
  const [d, setD] = useState(null);
  useEffect(() => {
    const cur = years.find((y) => y.isCurrent) || years[0];
    if (cur && !fy) setFy(String(cur.value));
  }, [years, fy]);
  useEffect(() => {
    if (!fy) return;
    setD(null);
    api.diff(fy).then(setD).catch(showApiError);
  }, [api, fy]);
  const rows = d ? (only === 'diff' ? d.rows.filter((r) => r.reason) : d.rows) : [];
  const total = d && ['एकूण', '', '', rs(d.totals.n8Amount), rs(d.totals.n9Amount), rs(d.totals.diffAmount), ''];
  const label = years.find((y) => String(y.value) === fy)?.label || '';
  return (
    <>
      <PageHeader
        title="नमुना ८-९ मधील फरक"
        subtitle="नमुना क्रमांक ८"
        description="नमुना ८ मधील कर व नमुना ९ ची चालू मागणी जुळते का ते तपासा"
        actions={rows.length > 0 && (
          <>
            <Button variant="secondary" icon={FileSpreadsheet} onClick={() => exportExcel('नमुना ८-९ फरक', HEADS.map((h) => h.label || h), rows.map((r) => cells(r, (x) => x)))}>Excel</Button>
            <Button variant="secondary" icon={Printer} onClick={() => { try { printDocument('नमुना ८-९ फरक', tableHtml(gp, 'नमुना ८-९ मधील मिळकतीमधील फरक', `आर्थिक वर्ष ${label}`, HEADS, rows.map((r) => cells(r, rs)), only === 'all' ? total : null), { landscape: true }); } catch (e) { showApiError(e); } }}>प्रिंट / PDF</Button>
          </>
        )}
      />
      <Card className="mb-5 flex flex-wrap items-end gap-4 p-5">
        <FormField id="df-fy" label="आर्थिक वर्ष" className="w-full sm:w-56"><Select id="df-fy" options={years} value={fy} isClearable={false} onChange={(x) => setFy(String(x))} /></FormField>
        <Tabs value={only} onChange={setOnly} tabs={[{ key: 'diff', label: 'फक्त फरक' }, { key: 'all', label: 'सर्व' }]} />
      </Card>
      {!d ? <Skeleton className="h-64 w-full" /> : (
        <>
          <Figures items={[['नमुना ८ मालमत्ता / कर', `${d.totals.n8Count} · ${rs(d.totals.n8Amount)}`], ['नमुना ९ मागण्या / कर', `${d.totals.n9Count} · ${rs(d.totals.n9Amount)}`], ['फरक असलेल्या मालमत्ता', d.totals.diffCount], ['एकूण फरक', rs(d.totals.diffAmount)]]} />
          {rows.length === 0 ? <EmptyState title="फरक नाही" description="नमुना ८ व नमुना ९ जुळतात." /> : <ReportTable caption="नमुना ८-९ फरक" heads={HEADS} rowKey={(i) => rows[i].id} rows={rows.map((r) => cells(r, rs))} total={only === 'all' ? total : null} />}
        </>
      )}
    </>
  );
}

export default function DiffPage() {
  return <RequireGp><Screen /></RequireGp>;
}
