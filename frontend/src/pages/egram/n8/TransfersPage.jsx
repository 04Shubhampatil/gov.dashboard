import { useMemo, useState } from 'react';
import { CheckCircle2, PauseCircle, Plus, Printer, Trash2, XCircle } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import DataTable from '../../../components/DataTable';
import DetailList from '../../../components/DetailList';
import RequireGp from '../../../components/egram/RequireGp';
import FileField, { FileLink } from '../../../components/egram/FileField';
import useSources from '../../../components/egram/useSources';
import { Badge, Button, Drawer, FormField, IconButton, Input, Select, Tabs, Textarea, useConfirm } from '../../../components/ui';
import useForm from '../../../utils/useForm';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { dmy, printDocument, rs, tableHtml } from '../../../utils/egramPrint';

export const TRANSFER_TYPES = [
  { value: 'owner', label: 'नवीन धारकाचे नाव लावणे' },
  { value: 'owner_remove', label: 'मालमत्ता धारकाचे नाव कमी करणे' },
  { value: 'occupant', label: 'भोगवटा धारकाचे नाव लावणे' },
  { value: 'occupant_remove', label: 'भोगवटा धारकाचे नाव कमी करणे' },
  { value: 'milkat_type', label: 'मिळकत प्रकार बदल' },
];
const STATES = [
  { key: 'open', label: 'प्रलंबित / स्थगित' },
  { key: 'approved', label: 'मंजूर' },
  { key: 'rejected', label: 'नाकारले' },
  { key: 'all', label: 'सर्व' },
];
const TONE = { pending: 'warning', hold: 'neutral', approved: 'success', rejected: 'danger' };
const today = () => new Date().toLocaleDateString('en-CA');
const changesText = (t) => t.changes.map((c) => `${c.label}: ${c.from} → ${c.to}`).join('; ');

const EMPTY = { propertyId: '', type: 'owner', newOwnerId: '', newSpouseId: '', newOccupantId: '', newMilkatTypeId: '', applicantName: '', applicantMobile: '', applicationDate: today(), reason: '', docFile: '' };

function ApplyDrawer({ gp, api, open, onClose, onSaved }) {
  const src = useSources(open ? gp.id : null, ['properties', 'persons', 'milkatTypes']);
  const form = useForm(EMPTY, {
    propertyId: { required: true }, type: { required: true }, applicantName: { required: true }, applicationDate: { required: true },
  });
  const v = form.values;
  const isOwner = v.type.startsWith('owner');
  const pick = (name, label, options, required, hint) => (
    <FormField id={`tr-${name}`} label={label} required={required} error={form.errors[name]} hint={hint} className="sm:col-span-2">
      <Select id={`tr-${name}`} options={options || []} value={v[name]} error={form.errors[name]} isClearable={!required} onChange={(x) => form.setField(name, x ? String(x) : '')} />
    </FormField>
  );
  const save = async () => {
    if (!form.validate()) return;
    const done = await form.submit(() => api.createTransfer(v));
    if (done) {
      notifySuccess('फेरफार अर्ज नोंदवला');
      form.reset({ ...EMPTY, applicationDate: today() });
      onSaved();
    }
  };
  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="नवीन फेरफार अर्ज"
      description="अर्ज मंजूर होईपर्यंत मालमत्तेत काहीही बदलत नाही"
      footer={<><Button variant="secondary" onClick={onClose}>रद्द करा</Button><Button type="submit" form="transfer-form" loading={form.saving}>अर्ज नोंदवा</Button></>}
    >
      <form id="transfer-form" noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="grid gap-5 sm:grid-cols-2">
        {pick('propertyId', 'मालमत्ता', src.properties, true)}
        {pick('type', 'फेरफार प्रकार', TRANSFER_TYPES, true)}
        {isOwner && pick('newOwnerId', v.type === 'owner' ? 'नवीन धारकाचे नाव' : 'राहणारा मालमत्ता धारक', src.persons, true, 'नाव यादीत नसल्यास आधी "नवीन नाव नोंदणी" करा')}
        {isOwner && pick('newSpouseId', 'पत्नी / वारस', src.persons, false)}
        {(isOwner || v.type === 'occupant') && pick('newOccupantId', 'नवीन भोगवटादार', src.persons, !isOwner, isOwner ? 'रिकामे ठेवल्यास: धारक स्वतः राहत असल्यास नवीन धारक, नाहीतर सध्याचाच भोगवटादार' : undefined)}
        {v.type === 'milkat_type' && pick('newMilkatTypeId', 'नवीन मिळकत प्रकार', src.milkatTypes, true, 'मंजुरीनंतर कर पुन्हा काढला जाईल')}
        <FormField id="tr-applicant" label="अर्जदाराचे नाव" required error={form.errors.applicantName}><Input id="tr-applicant" maxLength={150} value={v.applicantName} error={form.errors.applicantName} onChange={(e) => form.setField('applicantName', e.target.value)} /></FormField>
        <FormField id="tr-mobile" label="अर्जदाराचा मोबाईल" error={form.errors.applicantMobile}><Input id="tr-mobile" inputMode="numeric" maxLength={10} value={v.applicantMobile} error={form.errors.applicantMobile} onChange={(e) => form.setField('applicantMobile', e.target.value.replace(/\D/g, ''))} /></FormField>
        <FormField id="tr-date" label="अर्ज दिनांक" required error={form.errors.applicationDate}><Input id="tr-date" type="date" value={v.applicationDate} error={form.errors.applicationDate} onChange={(e) => form.setField('applicationDate', e.target.value)} /></FormField>
        <FormField id="tr-reason" label="फेरफाराचे कारण" className="sm:col-span-2" error={form.errors.reason}><Textarea id="tr-reason" rows={3} maxLength={500} value={v.reason} onChange={(e) => form.setField('reason', e.target.value)} /></FormField>
        <FormField id="tr-doc" label="कागदपत्र (खरेदीखत / वारस दाखला)" className="sm:col-span-2" error={form.errors.docFile}><FileField id="tr-doc" gpId={gp.id} value={v.docFile} onChange={(x) => form.setField('docFile', x)} /></FormField>
      </form>
    </Drawer>
  );
}

function DetailDrawer({ api, t, canDecide, onClose, onChanged }) {
  const form = useForm({ resolutionNo: '', resolutionDate: today(), comment: '' });
  const v = form.values;
  const [busy, setBusy] = useState('');
  const decide = async (status) => {
    setBusy(status);
    const done = await form.submit(() => api.decideTransfer(t.id, { ...v, status }));
    setBusy('');
    if (done) {
      notifySuccess({ approved: 'फेरफार मंजूर केला; मालमत्ता अद्ययावत झाली', rejected: 'अर्ज नाकारला', hold: 'अर्ज स्थगित ठेवला' }[status]);
      onChanged();
    }
  };
  const open = ['pending', 'hold'].includes(t.status);
  return (
    <Drawer
      open
      onClose={onClose}
      title={`फेरफार अर्ज क्र. ${t.id}`}
      description={`मालमत्ता ${t.propertyNo} · ${t.owner}`}
      footer={open && canDecide ? (
        <>
          <Button variant="danger" icon={XCircle} loading={busy === 'rejected'} disabled={Boolean(busy)} onClick={() => decide('rejected')}>नाकारा</Button>
          <Button variant="secondary" icon={PauseCircle} loading={busy === 'hold'} disabled={Boolean(busy)} onClick={() => decide('hold')}>स्थगित</Button>
          <Button variant="success" icon={CheckCircle2} loading={busy === 'approved'} disabled={Boolean(busy)} onClick={() => decide('approved')}>मंजूर करा</Button>
        </>
      ) : undefined}
    >
      <div className="space-y-6">
        <Badge tone={TONE[t.status]} dot>{t.statusLabel}</Badge>
        <DetailList
          items={[
            { label: 'फेरफार प्रकार', value: t.typeLabel, full: true },
            ...t.changes.map((c) => ({ label: c.label, value: `${c.from} → ${c.to}`, full: true })),
            { label: 'अर्जदार', value: t.applicantName }, { label: 'मोबाईल', value: t.applicantMobile },
            { label: 'अर्ज दिनांक', value: dmy(t.applicationDate) }, { label: 'वॉर्ड', value: t.ward },
            { label: 'कारण', value: t.reason, full: true }, { label: 'कागदपत्र', value: <FileLink name={t.docFile} /> },
            ...(t.oldTax !== null && t.oldTax !== t.newTax ? [{ label: 'कर', value: `${rs(t.oldTax)} → ${rs(t.newTax)}` }] : []),
            ...(t.decidedAt ? [{ label: 'ठराव', value: t.resolutionNo ? `${t.resolutionNo} · ${dmy(t.resolutionDate)}` : null }, { label: 'निर्णय घेणारे', value: `${t.decidedBy || '—'} · ${dmy(t.decidedAt)}` }, { label: 'शेरा', value: t.comment, full: true }] : []),
          ]}
        />
        {open && canDecide && (
          <div className="grid gap-4 rounded-xl border border-slate-200 p-4 sm:grid-cols-2">
            <FormField id="td-no" label="ठराव क्रमांक" error={form.errors.resolutionNo} hint="मंजुरीसाठी आवश्यक"><Input id="td-no" maxLength={60} value={v.resolutionNo} error={form.errors.resolutionNo} onChange={(e) => form.setField('resolutionNo', e.target.value)} /></FormField>
            <FormField id="td-date" label="ठराव दिनांक" error={form.errors.resolutionDate}><Input id="td-date" type="date" value={v.resolutionDate} error={form.errors.resolutionDate} onChange={(e) => form.setField('resolutionDate', e.target.value)} /></FormField>
            <FormField id="td-comment" label="शेरा / कारण" error={form.errors.comment} hint="नाकारताना किंवा स्थगित ठेवताना आवश्यक" className="sm:col-span-2"><Textarea id="td-comment" rows={2} maxLength={500} value={v.comment} error={form.errors.comment} onChange={(e) => form.setField('comment', e.target.value)} /></FormField>
          </div>
        )}
      </div>
    </Drawer>
  );
}

/** मालमत्ता फेरफार: applications (legacy-46), decisions (`decide`, legacy-47) and the approved list as a report (`report`, legacy-33). */
function Screen({ decide, report }) {
  const { gp } = useGp();
  const { can } = useAuth();
  const confirm = useConfirm();
  const api = useMemo(() => egramApi.changes(gp.id), [gp.id]);
  const [state, setState] = useState(report ? 'approved' : 'open');
  const [f, setF] = useState({ type: '', from: '', to: '' });
  const [adding, setAdding] = useState(false);
  const [viewing, setViewing] = useState(null);
  const [reload, setReload] = useState(0);
  const again = () => { setAdding(false); setViewing(null); setReload((n) => n + 1); };
  const module = report ? 'legacy-33' : decide ? 'legacy-47' : 'legacy-46';
  const canAdd = !report && (can('legacy-46', 'create') || can('legacy-47', 'create'));

  const remove = async (t) => {
    if (!(await confirm({ title: 'अर्ज हटवायचा?', description: `फेरफार अर्ज क्र. ${t.id} हटवला जाईल.`, confirmLabel: 'हटवा', tone: 'danger' }))) return;
    try {
      await api.removeTransfer(t.id);
      notifySuccess('अर्ज हटवला');
      again();
    } catch (e) {
      showApiError(e);
    }
  };
  const print = async () => {
    try {
      const { data } = await api.transfers({ state, ...f, type: f.type || undefined, from: f.from || undefined, to: f.to || undefined, limit: 1000 });
      printDocument('फेरफार अहवाल', tableHtml(gp, 'असेसमेंट रजिस्टर — फेरफार नुसार अहवाल', f.from || f.to ? `${dmy(f.from)} ते ${dmy(f.to)}` : '', ['अ.क्र.', 'मालमत्ता क्र.', 'वॉर्ड', 'फेरफार प्रकार', 'बदल', 'अर्जदार', 'ठराव क्र. / दिनांक', { label: 'जुना कर', n: true }, { label: 'नवीन कर', n: true }], data.map((t, i) => [i + 1, t.propertyNo, t.ward, t.typeLabel, changesText(t), t.applicantName, t.resolutionNo ? `${t.resolutionNo} / ${dmy(t.resolutionDate)}` : '', t.oldTax === null ? '' : rs(t.oldTax), t.newTax === null ? '' : rs(t.newTax)])), { landscape: true });
    } catch (e) {
      showApiError(e);
    }
  };

  const columns = [
    { header: 'अर्ज क्र.', key: 'id', sortKey: 'id' },
    { header: 'मालमत्ता क्र.', key: 'propertyNo', render: (r) => <span className="font-semibold text-slate-900">{r.propertyNo}</span>, excel: (r) => r.propertyNo },
    { header: 'वॉर्ड', key: 'ward' },
    { header: 'फेरफार प्रकार', key: 'typeLabel' },
    { header: 'बदल', render: (r) => <span className="text-xs leading-5">{r.changes.map((c) => <span key={c.label} className="block">{c.label}: {c.from} → <b>{c.to}</b></span>)}</span>, excel: changesText },
    { header: 'अर्जदार', key: 'applicantName' },
    { header: 'अर्ज दिनांक', render: (r) => dmy(r.applicationDate), excel: (r) => dmy(r.applicationDate), sortKey: 'applicationDate' },
    { header: 'ठराव', render: (r) => (r.resolutionNo ? `${r.resolutionNo} · ${dmy(r.resolutionDate)}` : '—'), excel: (r) => (r.resolutionNo ? `${r.resolutionNo} · ${dmy(r.resolutionDate)}` : '') },
    { header: 'स्थिती', render: (r) => <Badge tone={TONE[r.status]} dot>{r.statusLabel}</Badge>, excel: (r) => r.statusLabel },
    {
      header: 'कृती', export: false, align: 'right',
      render: (r) => (
        <div className="flex items-center justify-end gap-1">
          <Button size="sm" variant={decide && ['pending', 'hold'].includes(r.status) ? 'primary' : 'secondary'} onClick={() => setViewing(r)}>{decide && ['pending', 'hold'].includes(r.status) ? 'तपासा / मंजूर' : 'पहा'}</Button>
          {!report && r.status !== 'approved' && can(module, 'delete') && <IconButton icon={Trash2} label="हटवा" tone="danger" onClick={() => remove(r)} />}
        </div>
      ),
    },
  ];
  return (
    <>
      <PageHeader
        title={report ? 'असेसमेंट रजिस्टर फेरफार नुसार अहवाल' : decide ? 'मालमत्ता फेरफार' : 'मालमत्ता फेरफार अर्ज'}
        subtitle="नमुना क्रमांक ८"
        description={report ? 'ठराव दिनांकानुसार मंजूर झालेले फेरफार' : decide ? 'अर्ज तपासून मंजूर करा; मंजुरीनंतर नमुना ८ मध्ये नाव / मिळकत प्रकार आपोआप बदलतो' : 'नाव लावणे, नाव कमी करणे किंवा मिळकत प्रकार बदलण्याचा अर्ज'}
        actions={<>{report && <Button variant="secondary" icon={Printer} onClick={print}>प्रिंट / PDF</Button>}{canAdd && <Button icon={Plus} onClick={() => setAdding(true)}>नवीन अर्ज</Button>}</>}
      />
      {!report && <Tabs tabs={STATES} value={state} onChange={setState} className="mb-4" />}
      <DataTable
        columns={columns}
        fetcher={api.transfers}
        params={{ state, ...f }}
        reloadKey={reload}
        excelName={report ? 'फेरफार अहवाल' : 'मालमत्ता फेरफार'}
        emptyDescription={state === 'open' ? 'प्रलंबित फेरफार अर्ज नाही.' : 'या निवडीत फेरफार नाही.'}
        filters={
          <>
            <Select className="w-full sm:w-64" aria-label="फेरफार प्रकार" placeholder="सर्व फेरफार प्रकार" options={TRANSFER_TYPES} value={f.type} onChange={(x) => setF((s) => ({ ...s, type: x || '' }))} />
            {report && <Input type="date" aria-label="ठराव दिनांक पासून" className="w-full sm:w-40" value={f.from} onChange={(e) => setF((s) => ({ ...s, from: e.target.value }))} />}
            {report && <Input type="date" aria-label="ठराव दिनांक पर्यंत" className="w-full sm:w-40" value={f.to} onChange={(e) => setF((s) => ({ ...s, to: e.target.value }))} />}
          </>
        }
      />
      <ApplyDrawer gp={gp} api={api} open={adding} onClose={() => setAdding(false)} onSaved={again} />
      {viewing && <DetailDrawer api={api} t={viewing} canDecide={decide && can('legacy-47', 'edit')} onClose={() => setViewing(null)} onChanged={again} />}
    </>
  );
}

export default function TransfersPage(props) {
  return (
    <RequireGp>
      <Screen key={`${props.decide}-${props.report}`} {...props} />
    </RequireGp>
  );
}
