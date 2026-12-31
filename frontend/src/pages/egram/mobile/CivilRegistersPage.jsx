import { useEffect, useMemo, useState } from 'react';
import { BadgeCheck, FileBadge, Plus, Printer } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import DataTable from '../../../components/DataTable';
import DetailList from '../../../components/DetailList';
import RequireGp from '../../../components/egram/RequireGp';
import { Badge, Button, Drawer, FormField, Input, Select, Skeleton, Tabs } from '../../../components/ui';
import useForm from '../../../utils/useForm';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { dmy, printDocument, tableHtml } from '../../../utils/egramPrint';

const TITLES = { birth: 'जन्म रजिस्टर', death: 'मृत्यू रजिस्टर', marriage: 'विवाह रजिस्टर' };
const GENDERS = ['पुरुष', 'स्त्री', 'इतर'].map((v) => ({ value: v, label: v }));
const isDate = (k) => /date/i.test(k);
const today = () => new Date().toLocaleDateString('en-CA');
const show = (k, v) => (isDate(k) ? dmy(v) : v);

function AddDrawer({ api, type, meta, onClose, onSaved }) {
  const fields = meta.fields[type];
  const form = useForm({ registerNo: '', registrationDate: today(), ...Object.fromEntries(fields.map(([k]) => [k, ''])) }, { registrationDate: { required: true }, ...Object.fromEntries(fields.map(([k, , required]) => [k, { required }])) });
  const v = form.values;
  const err = (k) => form.errors[k] || form.errors[`data.${k}`];
  const save = async () => {
    if (!form.validate()) return;
    const data = Object.fromEntries(fields.map(([k]) => [k, v[k]]));
    if (await form.submit(() => api.create({ type, registerNo: v.registerNo, registrationDate: v.registrationDate, data }))) {
      notifySuccess('नोंद जतन केली');
      onSaved();
    }
  };
  return (
    <Drawer open onClose={onClose} title={`${TITLES[type]} — नवीन नोंद`} footer={<><Button variant="secondary" onClick={onClose}>रद्द करा</Button><Button type="submit" form="civil-form" loading={form.saving}>साठवा (Save)</Button></>}>
      <form id="civil-form" noValidate className="grid gap-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <FormField id="cv-no" label="नोंदणी क्रमांक" error={err('registerNo')} hint={`रिकामे ठेवल्यास आपोआप (${meta.year} साठी पुढील: ${meta.nextNo[type]})`}><Input id="cv-no" maxLength={30} value={v.registerNo} error={err('registerNo')} onChange={(e) => form.setField('registerNo', e.target.value)} /></FormField>
        <FormField id="cv-date" label="नोंदणी दिनांक" required error={err('registrationDate')}><Input id="cv-date" type="date" value={v.registrationDate} error={err('registrationDate')} onChange={(e) => form.setField('registrationDate', e.target.value)} /></FormField>
        {fields.map(([k, label, required]) => (
          <FormField key={k} id={`cv-${k}`} label={label} required={required} error={err(k)}>
            {k === 'gender'
              ? <Select id={`cv-${k}`} options={GENDERS} value={v[k]} error={err(k)} onChange={(x) => form.setField(k, x || '')} />
              : <Input id={`cv-${k}`} type={isDate(k) ? 'date' : 'text'} inputMode={/age|mobile/i.test(k) ? 'numeric' : undefined} maxLength={/mobile/i.test(k) ? 10 : 300} value={v[k]} error={err(k)} onChange={(e) => form.setField(k, e.target.value)} />}
          </FormField>
        ))}
      </form>
    </Drawer>
  );
}

function Screen({ type }) {
  const { gp } = useGp();
  const { can } = useAuth();
  const nav = useNavigate();
  const api = useMemo(() => egramApi.civil(gp.id), [gp.id]);
  const [meta, setMeta] = useState(null);
  const [state, setState] = useState('all');
  const [reload, setReload] = useState(0);
  const [adding, setAdding] = useState(false);
  const [row, setRow] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.meta().then(setMeta).catch(showApiError); }, [api, reload]);
  if (!meta) return <Skeleton className="h-64 w-full" />;
  const fields = meta.fields[type];
  const act = async (fn, message) => {
    setBusy(true);
    try {
      const out = await fn();
      notifySuccess(message);
      setReload((n) => n + 1);
      return out;
    } catch (e) {
      showApiError(e);
      return null;
    } finally {
      setBusy(false);
    }
  };
  const print = async () => {
    try {
      const { data } = await api.list({ type, state, limit: 1000 });
      const heads = ['नोंदणी क्र.', 'नोंदणी दिनांक', ...fields.map(([, l]) => l)];
      printDocument(TITLES[type], tableHtml(gp, TITLES[type], '', heads, data.map((r) => [`${r.registerNo}/${r.registrationYear}`, dmy(r.registrationDate), ...fields.map(([k]) => (r.data[k] ? show(k, r.data[k]) : ''))])), { landscape: true });
    } catch (e) {
      showApiError(e);
    }
  };
  const main = fields.slice(0, 6);
  return (
    <>
      <PageHeader
        title={TITLES[type]}
        subtitle="ग्राम आवश्यक रजिस्टर"
        description="ॲपमधून व येथून केलेल्या नोंदी; पडताळणीनंतर दाखला काढता येतो"
        actions={<><Button variant="secondary" icon={Printer} onClick={print}>प्रिंट / PDF</Button>{can('mobile-registers', 'create') && <Button icon={Plus} onClick={() => setAdding(true)}>नवीन नोंद</Button>}</>}
      />
      <Tabs className="mb-4" value={state} onChange={setState} tabs={[{ key: 'all', label: 'सर्व' }, { key: 'draft', label: 'पडताळणी बाकी' }, { key: 'verified', label: 'पडताळलेल्या' }]} />
      <DataTable
        columns={[
          { header: 'नोंदणी क्र.', render: (r) => `${r.registerNo}/${r.registrationYear}`, excel: (r) => `${r.registerNo}/${r.registrationYear}` },
          { header: 'नोंदणी दिनांक', sortKey: 'registrationDate', render: (r) => dmy(r.registrationDate), excel: (r) => dmy(r.registrationDate) },
          ...main.map(([k, l]) => ({ header: l, render: (r) => (r.data[k] ? show(k, r.data[k]) : '—'), excel: (r) => (r.data[k] ? show(k, r.data[k]) : '') })),
          { header: 'स्थिती', render: (r) => <Badge dot tone={r.status === 'verified' ? 'success' : 'warning'}>{r.statusLabel}</Badge>, excel: (r) => r.statusLabel },
          { header: 'कृती', export: false, align: 'right', render: (r) => <Button size="sm" variant="secondary" onClick={() => setRow(r)}>पहा</Button> },
        ]}
        fetcher={api.list}
        params={{ type, state }}
        reloadKey={reload}
        excelName={TITLES[type]}
      />
      {adding && <AddDrawer api={api} type={type} meta={meta} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); setReload((n) => n + 1); }} />}
      {row && (
        <Drawer
          open
          onClose={() => setRow(null)}
          title={`${row.typeLabel} क्र. ${row.registerNo}/${row.registrationYear}`}
          description={row.status === 'verified' ? `पडताळणी: ${row.verifiedBy || '—'} · ${dmy(row.verifiedAt)}` : 'पडताळणी बाकी'}
          footer={
            <>
              {row.status !== 'verified' && can('mobile-registers', 'edit') && <Button icon={BadgeCheck} loading={busy} onClick={async () => { const r = await act(() => api.verify(row.id), 'नोंद पडताळली'); if (r) setRow(r); }}>पडताळणी करा</Button>}
              {row.status === 'verified' && can('mobile-certificates', 'create') && <Button icon={FileBadge} loading={busy} onClick={async () => { if (await act(() => api.certificate(row.id), 'दाखला तयार आहे')) nav('/gp/mobile/certificates'); }}>दाखला काढा</Button>}
            </>
          }
        >
          <DetailList items={[{ label: 'नोंदणी दिनांक', value: dmy(row.registrationDate) }, ...fields.map(([k, l]) => ({ label: l, value: row.data[k] ? show(k, row.data[k]) : null }))]} />
          {row.photos.length > 0 && <div className="mt-6 grid grid-cols-2 gap-3">{row.photos.map((p) => <a key={p.url} href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt={p.label || 'नोंदीचा फोटो'} className="rounded-lg border border-slate-200" /></a>)}</div>}
        </Drawer>
      )}
    </>
  );
}

/** `type` = birth | death | marriage. */
export default function CivilRegistersPage({ type }) {
  return <RequireGp><Screen key={type} type={type} /></RequireGp>;
}
