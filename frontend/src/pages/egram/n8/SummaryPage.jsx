import { useCallback, useEffect, useMemo, useState } from 'react';
import { BadgeCheck, FileSpreadsheet, Printer, Trash2 } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import ReportTable from '../../../components/egram/ReportTable';
import { Badge, Button, Card, EmptyState, FormField, IconButton, Input, Select, Skeleton, useConfirm } from '../../../components/ui';
import useForm from '../../../utils/useForm';
import { exportExcel } from '../../../utils/excel';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { dmy, printDocument, rs, tableHtml } from '../../../utils/egramPrint';

const today = () => new Date().toLocaleDateString('en-CA');
const HEADS = ['वॉर्ड', { label: 'मालमत्ता', n: true }, { label: 'प्रमाणित', n: true }, { label: 'क्षेत्रफळ (चौ.फू.)', n: true }, { label: 'भांडवली मूल्य', n: true }, { label: 'इमारत कर', n: true }, { label: 'खुली जागा कर', n: true }, { label: 'दिवाबत्ती', n: true }, { label: 'आरोग्य', n: true }, { label: 'पाणीपट्टी', n: true }, { label: 'सूट', n: true }, { label: 'एकूण कर', n: true }];
const MONEY = ['valuation', 'buildingTax', 'openLandTax', 'lightTax', 'healthTax', 'waterTax', 'exemption', 'totalTax'];
const cells = (r, name, money = rs) => [name, r.properties, r.certified, r.areaSqft, ...MONEY.map((k) => money(r[k]))];

/** असेसमेंट रजिस्टर गोषवारा: ward totals of a period, certified with a ठराव. */
function Screen() {
  const { gp } = useGp();
  const { can } = useAuth();
  const confirm = useConfirm();
  const api = useMemo(() => egramApi.changes(gp.id), [gp.id]);
  const [periods, setPeriods] = useState([]);
  const [periodId, setPeriodId] = useState('');
  const [d, setD] = useState(null);
  const form = useForm({ resolutionNo: '', certifiedDate: today(), remarks: '' }, { resolutionNo: { required: true }, certifiedDate: { required: true } });
  const v = form.values;

  useEffect(() => {
    egramApi.properties(gp.id).options().then((o) => {
      const l = o.periods.filter((p) => p.cause === 'namuna8');
      setPeriods(l);
      if (l[0]) setPeriodId(String(l[0].value));
    }).catch(showApiError);
  }, [gp.id]);
  const load = useCallback(() => {
    if (!periodId) return;
    setD(null);
    api.summary(periodId).then(setD).catch(showApiError);
  }, [api, periodId]);
  useEffect(load, [load]);

  const certify = async () => {
    if (!form.validate()) return;
    if (await form.submit(() => api.certifySummary({ ...v, periodId }))) {
      notifySuccess('गोषवारा प्रमाणित केला');
      form.reset({ resolutionNo: '', certifiedDate: today(), remarks: '' });
      load();
    }
  };
  const remove = async (c) => {
    if (!(await confirm({ title: 'प्रमाणीकरण हटवायचे?', description: `ठराव ${c.resolutionNo} · ${dmy(c.certifiedDate)}`, confirmLabel: 'हटवा', tone: 'danger' }))) return;
    try {
      await api.removeSummary(c.id);
      load();
    } catch (e) {
      showApiError(e);
    }
  };
  const last = d?.certificates[0];
  const print = () => {
    try {
      printDocument('असेसमेंट रजिस्टर गोषवारा', tableHtml(gp, 'नमुना ८ — असेसमेंट रजिस्टर गोषवारा', `कालावधी ${d.period}${last ? ` · ठराव क्र. ${last.resolutionNo} दि. ${dmy(last.certifiedDate)}` : ''}`, HEADS, d.wards.map((w) => cells(w, w.ward)), cells(d.totals, 'एकूण')), { landscape: true });
    } catch (e) {
      showApiError(e);
    }
  };

  return (
    <>
      <PageHeader
        title="असेसमेंट रजिस्टर गोषवारा प्रमाणीकरण"
        subtitle="नमुना क्रमांक ८"
        description="वॉर्डनुसार एकूण मालमत्ता व कर; ठरावासह प्रमाणित करा"
        actions={d?.wards.length > 0 && (
          <>
            <Button variant="secondary" icon={FileSpreadsheet} onClick={() => exportExcel('गोषवारा', HEADS.map((h) => h.label || h), [...d.wards.map((w) => cells(w, w.ward, (x) => x)), cells(d.totals, 'एकूण', (x) => x)])}>Excel</Button>
            <Button variant="secondary" icon={Printer} onClick={print}>प्रिंट / PDF</Button>
          </>
        )}
      />
      <Card className="mb-5 p-5"><FormField id="gs-period" label="कालावधी" className="max-w-sm"><Select id="gs-period" options={periods} value={periodId} isClearable={false} onChange={(x) => setPeriodId(String(x))} /></FormField></Card>
      {!periodId ? <EmptyState title="नमुना ८ कालावधी नोंदवलेला नाही" /> : !d ? <Skeleton className="h-64 w-full" /> : d.wards.length === 0 ? (
        <EmptyState title="या कालावधीत मालमत्ता नाही" />
      ) : (
        <>
          <ReportTable caption="गोषवारा" minWidth={1200} heads={HEADS} rows={d.wards.map((w) => cells(w, w.ward))} total={cells(d.totals, 'एकूण')} />
          <Card className="mt-5 p-5">
            <h2 className="mb-4 text-sm font-semibold text-slate-900">प्रमाणीकरण</h2>
            {can('legacy-35', 'create') && (
              <form noValidate className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => { e.preventDefault(); certify(); }}>
                <FormField id="gs-no" label="ठराव क्रमांक" required error={form.errors.resolutionNo}><Input id="gs-no" maxLength={60} value={v.resolutionNo} error={form.errors.resolutionNo} onChange={(e) => form.setField('resolutionNo', e.target.value)} /></FormField>
                <FormField id="gs-date" label="प्रमाणीकरण दिनांक" required error={form.errors.certifiedDate}><Input id="gs-date" type="date" value={v.certifiedDate} error={form.errors.certifiedDate} onChange={(e) => form.setField('certifiedDate', e.target.value)} /></FormField>
                <FormField id="gs-rem" label="शेरा"><Input id="gs-rem" maxLength={255} value={v.remarks} onChange={(e) => form.setField('remarks', e.target.value)} /></FormField>
                <Button type="submit" icon={BadgeCheck} loading={form.saving} className="sm:mt-6">प्रमाणित करा</Button>
              </form>
            )}
            {d.certificates.length === 0 ? <p className="mt-4 text-sm text-slate-500">अजून प्रमाणीकरण झालेले नाही.</p> : (
              <ul className="mt-4 divide-y divide-slate-100 text-sm">
                {d.certificates.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 py-2.5">
                    <span>ठराव <b>{c.resolutionNo}</b> · {dmy(c.certifiedDate)} · {c.properties} मालमत्ता · {rs(c.totalTax)} · {c.by}</span>
                    <Badge tone={c.matches ? 'success' : 'warning'}>{c.matches ? 'सध्याच्या माहितीशी जुळते' : 'नंतर माहिती बदलली आहे'}</Badge>
                    {can('legacy-35', 'delete') && <IconButton icon={Trash2} label="हटवा" tone="danger" onClick={() => remove(c)} />}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </>
  );
}

export default function SummaryPage() {
  return <RequireGp><Screen /></RequireGp>;
}
