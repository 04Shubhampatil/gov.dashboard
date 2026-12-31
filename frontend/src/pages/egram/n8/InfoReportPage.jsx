import { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, Printer, Search } from 'lucide-react';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import ReportTable from '../../../components/egram/ReportTable';
import { Button, Card, EmptyState, FormField, Select } from '../../../components/ui';
import { exportExcel } from '../../../utils/excel';
import { notifyError, showApiError } from '../../../utils/notify';
import { printDocument, rs, tableHtml } from '../../../utils/egramPrint';

const YES_NO = [{ value: 'yes', label: 'होय' }, { value: 'no', label: 'नाही' }];
const HEADS = ['अ.क्र.', 'मालमत्ता क्र.', 'वॉर्ड', 'रस्ता', 'मालमत्ता धारक', 'भोगवटादार', 'वर्णन', { label: 'क्षेत्रफळ (चौ.फू.)', n: true }, { label: 'एकूण कर', n: true }, 'शेरा'];
const cells = (r, i, money) => [i + 1, r.propertyNo, r.ward, r.road, r.owner, r.occupant, r.description.join('; '), r.areaSqft, money(r.totalTax), r.remarks || ''];
const SHOW = 500;

/** नमुना ८ माहिती अहवाल: properties filtered by मिळकत प्रकार, पाणी, बोजा, प्रमाणीकरण. */
function Screen() {
  const { gp } = useGp();
  const [opts, setOpts] = useState(null);
  const [f, setF] = useState({ periodId: '', wardId: '', roadId: '', milkatTypeId: '', waterType: '', boja: '', certified: '' });
  const [all, setAll] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    egramApi.properties(gp.id).options().then(setOpts).catch(showApiError);
  }, [gp.id]);
  const set = (k) => (x) => setF((s) => ({ ...s, [k]: x ? String(x) : '' }));
  const run = async () => {
    setBusy(true);
    try {
      setAll((await egramApi.assessmentRegister(gp.id, { periodId: f.periodId || undefined, wardId: f.wardId || undefined, roadId: f.roadId || undefined })).rows);
    } catch (e) {
      showApiError(e);
    } finally {
      setBusy(false);
    }
  };
  const rows = useMemo(() => (all || []).filter((r) =>
    (!f.milkatTypeId || r.milkatTypeIds.includes(Number(f.milkatTypeId))) && (!f.waterType || (r.waterType || 'none') === f.waterType)
    && (!f.boja || r.hasBoja === (f.boja === 'yes')) && (!f.certified || r.certified === (f.certified === 'yes'))), [all, f]);
  const sum = (k) => Math.round(rows.reduce((s, r) => s + Number(r[k] || 0), 0) * 100) / 100;
  const total = ['', 'एकूण', '', '', '', '', '', sum('areaSqft'), rs(sum('totalTax')), ''];
  const field = (k, label, options, placeholder) => <FormField id={`ir-${k}`} label={label}><Select id={`ir-${k}`} options={options || []} value={f[k]} placeholder={placeholder} onChange={set(k)} /></FormField>;
  const print = () => {
    if (rows.length > 3000) return notifyError('यादी खूप मोठी आहे', 'वॉर्ड किंवा रस्ता निवडून छापा.');
    try {
      return printDocument('नमुना ८ माहिती अहवाल', tableHtml(gp, 'नमुना क्र. ८ माहिती अहवाल', `${rows.length} मालमत्ता`, HEADS, rows.map((r, i) => cells(r, i, rs)), total), { landscape: true });
    } catch (e) {
      return showApiError(e);
    }
  };
  return (
    <>
      <PageHeader
        title="नमुना क्र. ८ माहिती अहवाल"
        subtitle="नमुना क्रमांक ८"
        description="मिळकत प्रकार, पाणी वापर, बोजा किंवा प्रमाणीकरणानुसार मालमत्तांची यादी"
        actions={rows.length > 0 && (
          <>
            <Button variant="secondary" icon={FileSpreadsheet} onClick={() => exportExcel('नमुना ८ माहिती अहवाल', HEADS.map((h) => h.label || h), rows.map((r, i) => cells(r, i, (x) => x)))}>Excel</Button>
            <Button variant="secondary" icon={Printer} onClick={print}>प्रिंट / PDF</Button>
          </>
        )}
      />
      <Card className="mb-5 p-5">
        <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {field('periodId', 'कालावधी', opts?.periods.filter((p) => p.cause === 'namuna8'), 'सर्व कालावधी')}
          {field('wardId', 'वॉर्ड', opts?.wards, 'सर्व वॉर्ड')}
          {field('roadId', 'रस्ता', opts?.roads, 'सर्व रस्ते')}
          {field('milkatTypeId', 'मिळकत प्रकार', opts?.milkatTypes, 'सर्व प्रकार')}
          {field('waterType', 'पाणीपट्टी प्रकार', opts?.waterTypes, 'सर्व')}
          {field('boja', 'बोजा आहे', YES_NO, 'सर्व')}
          {field('certified', 'प्रमाणित', YES_NO, 'सर्व')}
          <Button icon={Search} loading={busy} onClick={run}>रिपोर्ट</Button>
        </div>
      </Card>
      {!all ? <EmptyState icon={Search} title="निवड करून 'रिपोर्ट' दाबा" /> : rows.length === 0 ? <EmptyState title="या निवडीसाठी मालमत्ता नाही" /> : (
        <>
          <p className="mb-3 text-sm text-slate-600">{rows.length} मालमत्ता{rows.length > SHOW ? ` — पहिल्या ${SHOW} दाखवल्या आहेत; सर्व Excel मध्ये` : ''}</p>
          <ReportTable caption="माहिती अहवाल" minWidth={1100} heads={HEADS} rowKey={(i) => rows[i].id} rows={rows.slice(0, SHOW).map((r, i) => cells(r, i, rs))} total={total} />
        </>
      )}
    </>
  );
}

export default function InfoReportPage() {
  return <RequireGp><Screen /></RequireGp>;
}
