import { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, Printer } from 'lucide-react';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import ReportTable from '../../../components/egram/ReportTable';
import { Card, Button, EmptyState, FormField, Select, Skeleton } from '../../../components/ui';
import { exportExcel } from '../../../utils/excel';
import { showApiError } from '../../../utils/notify';
import { printDocument, rs, tableHtml, useFinancialYears } from '../../../utils/egramPrint';

const NUMS = [['units', 'युनिट'], ['old', 'मागील बाकी'], ['current', 'चालू बिल'], ['penalty', 'दंड'], ['discount', 'सूट'], ['demand', 'एकूण मागणी'], ['collectedOld', 'मागील वसूल'], ['collectedCurrent', 'चालू वसूल'], ['collected', 'एकूण वसूल'], ['pending', 'बाकी']];
const HEADS = ['नळ क्र.', 'मीटर क्र.', 'मालमत्ता क्र.', 'नळ धारक', ...NUMS.map(([, label]) => ({ label, n: true })), 'पावत्या'];
const cells = (r, money) => [r.connectionNo, r.meterNo, r.propertyNo, r.holder, ...NUMS.map(([k]) => (k === 'units' ? r[k] : money(r[k]))), r.receipts.join(', ')];

/** नळ जोडणी (मीटर) मागणी व वसुली रजिस्टर for one financial year. */
function Screen() {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.waterMeter(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [fy, setFy] = useState('');
  const [d, setD] = useState(null);
  useEffect(() => {
    const cur = years.find((y) => y.isCurrent) || years[0];
    if (cur && !fy) setFy(String(cur.value));
  }, [years, fy]);
  useEffect(() => {
    if (!fy) return;
    setD(null);
    api.ledger(fy).then(setD).catch(showApiError);
  }, [api, fy]);
  const total = d && ['एकूण', '', '', '', ...NUMS.map(([k]) => (k === 'units' ? d.totals[k] : rs(d.totals[k]))), ''];
  return (
    <>
      <PageHeader
        title="नळ जोडणी वसूल रजिस्टर"
        subtitle="पाणी मीटर"
        description="प्रत्येक मीटरची मागील बाकी, चालू बिल, वसुली व शिल्लक"
        actions={d?.rows.length > 0 && (
          <>
            <Button variant="secondary" icon={FileSpreadsheet} onClick={() => exportExcel('नळ जोडणी वसूल रजिस्टर', HEADS.map((h) => h.label || h), d.rows.map((r) => cells(r, (x) => x)))}>Excel</Button>
            <Button variant="secondary" icon={Printer} onClick={() => { try { printDocument('नळ जोडणी वसूल रजिस्टर', tableHtml(gp, 'नळ जोडणी वसूल रजिस्टर', `आर्थिक वर्ष ${d.financialYear}`, HEADS, d.rows.map((r) => cells(r, rs)), total), { landscape: true }); } catch (e) { showApiError(e); } }}>प्रिंट / PDF</Button>
          </>
        )}
      />
      <Card className="mb-5 p-5"><FormField id="wl-fy" label="आर्थिक वर्ष" className="max-w-xs"><Select id="wl-fy" options={years} value={fy} isClearable={false} onChange={(x) => setFy(String(x))} /></FormField></Card>
      {!d ? <Skeleton className="h-64 w-full" /> : d.rows.length === 0 ? <EmptyState title="मीटर धारक नोंदवलेले नाहीत" description='आधी "मीटर पाणी दर" व "मीटर धारक" भरा.' /> : <ReportTable caption="नळ जोडणी वसूल रजिस्टर" minWidth={1400} heads={HEADS} rowKey={(i) => d.rows[i].id} rows={d.rows.map((r) => cells(r, rs))} total={total} />}
    </>
  );
}

export default function WaterLedgerPage() {
  return <RequireGp><Screen /></RequireGp>;
}
