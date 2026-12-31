import { useMemo, useState } from 'react';
import { BadgeCheck, History, Pencil } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import DataTable from '../../../components/DataTable';
import RequireGp from '../../../components/egram/RequireGp';
import useSources from '../../../components/egram/useSources';
import { Badge, Button, Checkbox, Drawer, FormField, Input, Select, Tabs, Textarea } from '../../../components/ui';
import useForm from '../../../utils/useForm';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { dmy, rs } from '../../../utils/egramPrint';

const MODES = {
  boja: { module: 'legacy-39', title: 'बोजा नोंद / कमी करणे', description: 'बँक किंवा संस्थेचा बोजा; नमुना ८ च्या शेरा रकान्यात छापला जातो', filter: 'boja', yes: 'बोजा असलेल्या', no: 'बोजा नसलेल्या' },
  number: { module: 'legacy-36', title: 'मालमत्ता अ.क्र. बदला', description: 'मालमत्ता क्रमांक बदला; जुना क्रमांक इतिहासात राहतो' },
  certify: { module: 'legacy-45', title: 'मालमत्ता माहिती प्रमाणीकरण', description: 'तपासलेल्या मालमत्ता प्रमाणित करा; नंतर माहिती बदलल्यास प्रमाणीकरण आपोआप निघते', filter: 'certified', yes: 'प्रमाणित', no: 'प्रमाणित नसलेल्या' },
};

function EditDrawer({ api, mode, row, onClose, onSaved }) {
  const isBoja = mode === 'boja';
  const form = useForm({ value: isBoja ? row.boja || '' : '', note: '' });
  const v = form.values;
  const field = isBoja ? 'boja' : 'propertyNo';
  const error = form.errors[field] || form.errors.value;
  const save = async (value) => {
    if (!isBoja && !value.trim()) {
      form.setErrors({ value: 'नवीन क्रमांक आवश्यक' });
      return;
    }
    const done = await form.submit(() => (isBoja ? api.setBoja(row.id, { boja: value, note: v.note }) : api.setPropertyNo(row.id, { propertyNo: value.trim(), note: v.note })));
    if (done) {
      notifySuccess(isBoja ? (value ? 'बोजा नोंदवला' : 'बोजा कमी केला') : 'मालमत्ता क्रमांक बदलला');
      onSaved();
    }
  };
  return (
    <Drawer
      open
      onClose={onClose}
      title={isBoja ? 'बोजा नोंद' : 'मालमत्ता क्रमांक बदला'}
      description={`मालमत्ता ${row.propertyNo} · ${row.owner}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>रद्द करा</Button>
          {isBoja && row.boja && <Button variant="danger" loading={form.saving} onClick={() => save('')}>बोजा कमी करा</Button>}
          <Button type="submit" form="state-form" loading={form.saving}>साठवा (Save)</Button>
        </>
      }
    >
      <form id="state-form" noValidate className="space-y-5" onSubmit={(e) => { e.preventDefault(); save(v.value); }}>
        {isBoja ? (
          <FormField id="st-value" label="बोजा तपशील" required error={error} hint="उदा. बँक ऑफ महाराष्ट्र, कर्ज ₹२,००,०००"><Textarea id="st-value" data-autofocus rows={3} maxLength={500} value={v.value} error={error} onChange={(e) => { form.setField('value', e.target.value); form.setErrors({}); }} /></FormField>
        ) : (
          <FormField id="st-value" label="नवीन मालमत्ता क्रमांक" required error={error} hint={`सध्याचा क्रमांक: ${row.propertyNo}`}><Input id="st-value" data-autofocus maxLength={30} value={v.value} error={error} onChange={(e) => { form.setField('value', e.target.value); form.setErrors({}); }} /></FormField>
        )}
        <FormField id="st-note" label="कारण / शेरा" error={form.errors.note}><Input id="st-note" maxLength={255} value={v.note} onChange={(e) => form.setField('note', e.target.value)} /></FormField>
      </form>
    </Drawer>
  );
}

function Screen({ mode }) {
  const cfg = MODES[mode];
  const { gp } = useGp();
  const { can } = useAuth();
  const api = useMemo(() => egramApi.changes(gp.id), [gp.id]);
  const src = useSources(gp.id, ['wards']);
  const [tab, setTab] = useState('list');
  const [f, setF] = useState({ wardId: '', state: '' });
  const [picked, setPicked] = useState(() => new Set());
  const [editing, setEditing] = useState(null);
  const [reload, setReload] = useState(0);
  const [meta, setMeta] = useState({});
  const [busy, setBusy] = useState(false);
  const canEdit = can(cfg.module, 'edit');
  const again = () => { setEditing(null); setPicked(new Set()); setReload((n) => n + 1); };
  const toggle = (id) => setPicked((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });

  const certify = async (ids, on) => {
    setBusy(true);
    try {
      const { count } = await api.certify(ids, on);
      notifySuccess(on ? `${count} मालमत्ता प्रमाणित केल्या` : `${count} मालमत्तांचे प्रमाणीकरण काढले`);
      again();
    } catch (e) {
      showApiError(e);
    } finally {
      setBusy(false);
    }
  };
  const certifyWard = async () => {
    try {
      const { data } = await api.state({ wardId: f.wardId || undefined, certified: 'no', limit: 1000 });
      if (data.length) await certify(data.map((r) => r.id), true);
    } catch (e) {
      showApiError(e);
    }
  };

  const columns = [
    ...(mode === 'certify' && canEdit ? [{ header: 'निवडा', export: false, render: (r) => <Checkbox checked={picked.has(r.id)} onChange={() => toggle(r.id)} label={`मालमत्ता ${r.propertyNo} निवडा`} /> }] : []),
    { header: 'मालमत्ता क्र.', key: 'propertyNo', sortKey: 'propertyNo', render: (r) => <span className="font-semibold text-slate-900">{r.propertyNo}</span>, excel: (r) => r.propertyNo },
    { header: 'वॉर्ड', key: 'ward' },
    { header: 'मालमत्ता धारक', key: 'owner', sortKey: 'owner' },
    { header: 'भोगवटादार', key: 'occupant' },
    { header: 'एकूण कर', align: 'right', sortKey: 'totalTax', render: (r) => rs(r.totalTax), excel: (r) => r.totalTax },
    ...(mode === 'boja' ? [{ header: 'बोजा', key: 'boja' }] : []),
    ...(mode === 'certify' ? [{ header: 'प्रमाणीकरण', render: (r) => (r.certifiedAt ? <Badge tone="success" dot>{dmy(r.certifiedAt)} · {r.certifiedBy}</Badge> : <Badge tone="warning">बाकी</Badge>), excel: (r) => (r.certifiedAt ? dmy(r.certifiedAt) : 'बाकी') }] : []),
    ...(canEdit
      ? [{
          header: 'कृती', export: false, align: 'right',
          render: (r) => (mode === 'certify'
            ? <Button size="sm" variant={r.certifiedAt ? 'secondary' : 'primary'} disabled={busy} onClick={() => certify([r.id], !r.certifiedAt)}>{r.certifiedAt ? 'प्रमाणीकरण काढा' : 'प्रमाणित करा'}</Button>
            : <Button size="sm" variant="secondary" icon={Pencil} onClick={() => setEditing(r)}>{mode === 'boja' ? (r.boja ? 'बदल / कमी करा' : 'बोजा नोंदवा') : 'क्रमांक बदला'}</Button>),
        }]
      : []),
  ];
  const historyCols = [
    { header: 'दिनांक', render: (r) => dmy(r.createdAt), excel: (r) => dmy(r.createdAt), sortKey: 'createdAt' },
    { header: 'मालमत्ता क्र.', key: 'propertyNo' }, { header: 'मालमत्ता धारक', key: 'owner' },
    { header: 'आधी', key: 'oldValue' }, { header: 'नंतर', render: (r) => r.newValue || (mode === 'boja' ? 'बोजा कमी केला' : '—'), excel: (r) => r.newValue || '' },
    { header: 'कारण', key: 'note' }, { header: 'बदल करणारे', key: 'by' },
  ];

  return (
    <>
      <PageHeader
        title={cfg.title}
        subtitle="नमुना क्रमांक ८"
        description={cfg.description}
        actions={mode === 'certify' && canEdit && (
          <>
            {picked.size > 0 && <Button icon={BadgeCheck} loading={busy} onClick={() => certify([...picked], true)}>निवडलेल्या {picked.size} प्रमाणित करा</Button>}
            <Button variant="secondary" icon={BadgeCheck} disabled={busy} onClick={certifyWard}>{f.wardId ? 'या वॉर्डातील सर्व' : 'सर्व'} बाकी प्रमाणित करा</Button>
          </>
        )}
      />
      {mode !== 'certify' && <Tabs className="mb-4" value={tab} onChange={setTab} tabs={[{ key: 'list', label: 'मालमत्ता यादी' }, { key: 'history', label: 'बदलांचा इतिहास' }]} />}
      {mode === 'certify' && meta.total !== undefined && <p className="mb-4 text-sm text-slate-600">एकूण {meta.total} पैकी <b>{meta.certified}</b> मालमत्ता प्रमाणित, <b>{Math.max(0, meta.total - meta.certified)}</b> बाकी.</p>}
      {tab === 'history' ? (
        <DataTable key="history" columns={historyCols} fetcher={api.history} params={{ kind: mode }} reloadKey={reload} excelName={`${cfg.title} — इतिहास`} emptyAction={<History className="size-5 text-slate-300" aria-hidden="true" />} />
      ) : (
        <DataTable
          key="list"
          columns={columns}
          fetcher={api.state}
          params={{ wardId: f.wardId, ...(cfg.filter ? { [cfg.filter]: f.state } : {}) }}
          reloadKey={reload}
          onMeta={setMeta}
          excelName={cfg.title}
          filters={
            <>
              <Select className="w-full sm:w-56" aria-label="वॉर्ड" placeholder="सर्व वॉर्ड" options={src.wards || []} value={f.wardId} onChange={(x) => setF((s) => ({ ...s, wardId: x ? String(x) : '' }))} />
              {cfg.filter && <Select className="w-full sm:w-56" aria-label="स्थिती" placeholder="सर्व मालमत्ता" options={[{ value: 'yes', label: cfg.yes }, { value: 'no', label: cfg.no }]} value={f.state} onChange={(x) => setF((s) => ({ ...s, state: x || '' }))} />}
            </>
          }
        />
      )}
      {editing && <EditDrawer api={api} mode={mode} row={editing} onClose={() => setEditing(null)} onSaved={again} />}
    </>
  );
}

/** One page for three jobs on registered properties; `mode` = boja | number | certify. */
export default function PropertyStatePage({ mode }) {
  return (
    <RequireGp>
      <Screen key={mode} mode={mode} />
    </RequireGp>
  );
}
