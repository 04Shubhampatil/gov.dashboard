import { useMemo, useState } from 'react';
import { Calculator, FileSpreadsheet, Save } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import DataTable from '../../../components/DataTable';
import RequireGp from '../../../components/egram/RequireGp';
import ReportTable, { Figures } from '../../../components/egram/ReportTable';
import useSources from '../../../components/egram/useSources';
import { Badge, Button, Card, Checkbox, EmptyState, FormField, Input, Select, Tabs, useConfirm } from '../../../components/ui';
import { exportExcel } from '../../../utils/excel';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { dmy, rs } from '../../../utils/egramPrint';

const SHOW = 300;
const EMPTY = { targetPeriodId: '', formula: '', latestRr: false, wardId: '', roadId: '', periodId: '' };
const FORMULAS = [{ value: '1', label: 'सूत्र क्रमांक 1' }, { value: '2', label: 'सूत्र क्रमांक 2' }];
const signed = (v) => (v > 0 ? `+${rs(v)}` : v < 0 ? `−${rs(-v)}` : rs(0));

function Screen({ generate }) {
  const { gp } = useGp();
  const { can } = useAuth();
  const confirm = useConfirm();
  const api = useMemo(() => egramApi.changes(gp.id), [gp.id]);
  const src = useSources(gp.id, ['periods', 'wards', 'roads']);
  const periods = useMemo(() => (src.periods || []), [src.periods]);
  const [tab, setTab] = useState('run');
  const [f, setF] = useState(EMPTY);
  const [note, setNote] = useState('');
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState('');
  const set = (k) => (x) => { setF((s) => ({ ...s, [k]: x ? String(x) : '' })); setData(null); };
  const canEdit = can('legacy-40', 'edit') || can('legacy-38', 'edit');

  const ready = data ? data.rows.filter((r) => r.changed && !r.warnings.length) : [];
  const sum = (k) => Math.round(ready.reduce((s, r) => s + r[k], 0) * 100) / 100;
  const preview = async () => {
    setBusy('preview');
    try {
      setData(await api.recalcPreview(f));
    } catch (e) {
      showApiError(e);
    } finally {
      setBusy('');
    }
  };
  const apply = async () => {
    if (!(await confirm({ title: `${ready.length} मालमत्तांची नवीन आकारणी साठवायची?`, description: `या मालमत्तांच्या एकूण करात ${signed(sum('diff'))} फरक पडेल. आधी तयार झालेली नमुना ९ मागणी बदलणार नाही.`, confirmLabel: 'साठवा', tone: 'primary' }))) return;
    setBusy('apply');
    try {
      let updated = 0;
      // the server takes a limited number at once
      for (let i = 0; i < ready.length; i += 500) updated += (await api.recalcApply({ targetPeriodId: f.targetPeriodId, formula: f.formula, latestRr: f.latestRr, note, ids: ready.slice(i, i + 500).map((r) => r.id) })).updated;
      notifySuccess(`${updated} मालमत्तांची नवीन आकारणी साठवली`);
      setData(await api.recalcPreview(f));
    } catch (e) {
      showApiError(e);
      setData(null);
    } finally {
      setBusy('');
    }
  };

  const heads = ['मालमत्ता क्र.', 'वॉर्ड', 'मालमत्ता धारक', { label: 'जुने मूल्य', n: true }, { label: 'नवीन मूल्य', n: true }, { label: 'जुना कर', n: true }, { label: 'नवीन कर', n: true }, { label: 'फरक', n: true }, 'स्थिती'];
  const shown = data ? data.rows.filter((r) => r.changed || r.warnings.length) : [];
  const stateOf = (r) => (r.warnings.length ? r.warnings.join('; ') : r.changed ? 'बदल होईल' : 'बदल नाही');

  return (
    <>
      <PageHeader
        title={generate ? 'असेसमेंट रजिस्टर (Auto generation)' : 'मिळकत कर आकारणी'}
        subtitle="नमुना क्रमांक ८"
        description="सध्याच्या मास्टर दरांनुसार कर पुन्हा काढा — आधी फरक तपासा, मगच साठवा"
      />
      <Tabs className="mb-4" value={tab} onChange={setTab} tabs={[{ key: 'run', label: 'नवीन आकारणी' }, { key: 'history', label: 'कमी / जादा अहवाल' }]} />
      {tab === 'history' ? (
        <DataTable
          columns={[
            { header: 'दिनांक', sortKey: 'createdAt', render: (r) => dmy(r.createdAt), excel: (r) => dmy(r.createdAt) },
            { header: 'मालमत्ता क्र.', key: 'propertyNo' }, { header: 'मालमत्ता धारक', key: 'owner' }, { header: 'आधी', key: 'oldValue' }, { header: 'नंतर', key: 'newValue' },
            { header: 'जुना कर', align: 'right', render: (r) => rs(r.oldTax), excel: (r) => r.oldTax }, { header: 'नवीन कर', align: 'right', render: (r) => rs(r.newTax), excel: (r) => r.newTax },
            { header: 'फरक', align: 'right', render: (r) => signed(r.diff), excel: (r) => r.diff }, { header: 'शेरा', key: 'note' }, { header: 'बदल करणारे', key: 'by' },
          ]}
          fetcher={api.history}
          params={{ kind: 'tax' }}
          excelName="कर कमी-जादा अहवाल"
          emptyDescription="अजून पुन्हा आकारणी केलेली नाही."
        />
      ) : (
        <>
          <Card className="mb-5 p-5">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <FormField id="rc-ward" label="वॉर्ड"><Select id="rc-ward" options={src.wards || []} value={f.wardId} placeholder="सर्व वॉर्ड" onChange={set('wardId')} /></FormField>
              <FormField id="rc-road" label="रस्ता"><Select id="rc-road" options={src.roads || []} value={f.roadId} placeholder="सर्व रस्ते" onChange={set('roadId')} /></FormField>
              <FormField id="rc-period" label="मालमत्तेचा सध्याचा कालावधी"><Select id="rc-period" options={periods} value={f.periodId} placeholder="सर्व कालावधी" onChange={set('periodId')} /></FormField>
              <FormField id="rc-target" label="नवीन कालावधी" hint="रिकामे ठेवल्यास कालावधी तोच राहील"><Select id="rc-target" options={periods} value={f.targetPeriodId} placeholder="कालावधी न बदलता" onChange={set('targetPeriodId')} /></FormField>
              <FormField id="rc-formula" label="सूत्र"><Select id="rc-formula" options={FORMULAS} value={f.formula} placeholder="सूत्र न बदलता" onChange={set('formula')} /></FormField>
              <label className="flex items-center gap-2 self-end pb-2 text-sm text-slate-700"><Checkbox checked={f.latestRr} onChange={(x) => { setF((s) => ({ ...s, latestRr: Boolean(x) })); setData(null); }} label="नवीनतम रेडीरेकनर दर वापरा" /> नवीनतम रेडीरेकनर दर वापरा</label>
            </div>
            <div className="mt-5"><Button icon={Calculator} loading={busy === 'preview'} disabled={Boolean(busy)} onClick={preview}>फरक तपासा</Button></div>
          </Card>
          {!data ? (
            <EmptyState icon={Calculator} title="निवड करून 'फरक तपासा' दाबा" description="तपासताना काहीही साठवले जात नाही" />
          ) : (
            <>
              <Figures items={[['तपासलेल्या मालमत्ता', data.rows.length], ['बदल होणाऱ्या', ready.length], ['दर नसल्याने अडलेल्या', data.totals.blocked], ['बदल होणाऱ्यांचा एकूण कर', `${rs(sum('oldTax'))} → ${rs(sum('newTax'))}`]]} />
              {shown.length === 0 ? (
                <EmptyState title="कोणताही फरक नाही" description="सर्व मालमत्तांची आकारणी सध्याच्या दरांशी जुळते." />
              ) : (
                <>
                  <div className="mb-3 flex flex-wrap items-end gap-3">
                    {canEdit && <Input aria-label="शेरा" placeholder="शेरा / ठराव क्रमांक" maxLength={255} className="sm:w-72" value={note} onChange={(e) => setNote(e.target.value)} />}
                    {canEdit && <Button icon={Save} loading={busy === 'apply'} disabled={!ready.length || Boolean(busy)} onClick={apply}>{ready.length} मालमत्ता साठवा</Button>}
                    <Button variant="secondary" icon={FileSpreadsheet} onClick={() => exportExcel('आकारणी फरक', heads.map((h) => h.label || h), shown.map((r) => [r.propertyNo, r.ward, r.owner, r.oldValuation, r.newValuation, r.oldTax, r.newTax, r.diff, stateOf(r)]))}>Excel</Button>
                    {shown.length > SHOW && <span className="text-sm text-slate-500">पहिल्या {SHOW} दाखवल्या आहेत; सर्व {shown.length} Excel मध्ये</span>}
                  </div>
                  <ReportTable
                    caption="नवीन आकारणीतील फरक"
                    heads={heads}
                    rowKey={(i) => shown[i].id}
                    rows={shown.slice(0, SHOW).map((r) => [<b key="n">{r.propertyNo}</b>, r.ward, r.owner, rs(r.oldValuation), rs(r.newValuation), rs(r.oldTax), rs(r.newTax), signed(r.diff), r.warnings.length ? <span key="s" className="text-xs text-rose-700">{r.warnings.join('; ')}</span> : <Badge key="s" tone="brand">बदल होईल</Badge>])}
                  />
                </>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}

/** Tax computed again for many properties: मिळकत कर आकारणी, and the same as असेसमेंट रजिस्टर auto generation (`generate`). */
export default function RecalcPage({ generate = false }) {
  return (
    <RequireGp>
      <Screen generate={generate} />
    </RequireGp>
  );
}
