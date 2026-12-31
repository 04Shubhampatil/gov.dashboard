import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, Plus } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import ReportTable from '../../../components/egram/ReportTable';
import { Badge, Button, Drawer, EmptyState, FormField, Input, Select, Skeleton, Tabs, Textarea } from '../../../components/ui';
import useForm from '../../../utils/useForm';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { dmy } from '../../../utils/egramPrint';

export const SABHA_STATUS = { scheduled: ['नियोजित', 'brand'], completed: ['पूर्ण', 'success'], cancelled: ['रद्द', 'danger'] };
const EMPTY = { id: 0, type: 'masik', title: '', date: '', time: '', venue: '', agenda: '', status: 'scheduled' };

/** Add / change a meeting. `sabha` = existing meeting or null for a new one. */
export function SabhaForm({ api, sabha, types, onClose, onSaved }) {
  const form = useForm(sabha ? Object.fromEntries(Object.keys(EMPTY).map((k) => [k, sabha[k] ?? ''])) : EMPTY, { type: { required: true }, title: { required: true }, date: { required: true } });
  const v = form.values;
  const input = (name, label, props = {}) => (
    <FormField id={`sb-${name}`} label={label} required={props.required} error={form.errors[name]} className={props.wide ? 'sm:col-span-2' : undefined}>
      <Input id={`sb-${name}`} type={props.type || 'text'} maxLength={props.max} value={v[name]} error={form.errors[name]} onChange={(e) => form.setField(name, e.target.value)} />
    </FormField>
  );
  const save = async () => {
    if (!form.validate()) return;
    let out;
    const body = { ...v, presentCount: sabha?.presentCount ?? null, minutes: sabha?.minutes ?? null };
    if (await form.submit(async () => { out = await (sabha ? api.update(sabha.id, body) : api.create(body)); })) {
      notifySuccess(sabha ? 'सभा अद्ययावत केली' : 'सभा नोंदवली');
      onSaved(out);
    }
  };
  return (
    <Drawer open onClose={onClose} title={sabha ? 'सभा — बदल' : 'नवीन सभा'} footer={<><Button variant="secondary" onClick={onClose}>रद्द करा</Button><Button type="submit" form="sabha-form" loading={form.saving}>साठवा (Save)</Button></>}>
      <form id="sabha-form" noValidate className="grid gap-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <FormField id="sb-type" label="सभेचा प्रकार" required error={form.errors.type}><Select id="sb-type" options={types} value={v.type} isClearable={false} onChange={(x) => form.setField('type', x)} /></FormField>
        {sabha && <FormField id="sb-status" label="स्थिती" required><Select id="sb-status" isClearable={false} options={Object.entries(SABHA_STATUS).map(([value, [label]]) => ({ value, label }))} value={v.status} onChange={(x) => form.setField('status', x)} /></FormField>}
        {input('title', 'सभेचे नाव / विषय', { required: true, wide: true, max: 200 })}
        {input('date', 'दिनांक', { required: true, type: 'date' })}
        {input('time', 'वेळ', { type: 'time' })}
        {input('venue', 'ठिकाण', { wide: true, max: 200 })}
        <FormField id="sb-agenda" label="सभेपुढील विषय (अजेंडा)" className="sm:col-span-2" hint="प्रत्येक विषय नवीन ओळीवर" error={form.errors.agenda}><Textarea id="sb-agenda" rows={7} maxLength={5000} value={v.agenda} onChange={(e) => form.setField('agenda', e.target.value)} /></FormField>
      </form>
    </Drawer>
  );
}

function Screen() {
  const { gp } = useGp();
  const { can } = useAuth();
  const nav = useNavigate();
  const api = useMemo(() => egramApi.sabhas(gp.id), [gp.id]);
  const [types, setTypes] = useState([]);
  const [list, setList] = useState(null);
  const [type, setType] = useState('all');
  const [adding, setAdding] = useState(false);
  const load = useCallback(() => { api.list().then(setList).catch((e) => { showApiError(e); setList([]); }); }, [api]);
  useEffect(load, [load]);
  useEffect(() => { api.types().then(setTypes).catch(() => {}); }, [api]);
  const rows = (list || []).filter((s) => type === 'all' || s.type === type);
  const add = can('mobile-sabha', 'create') && <Button icon={Plus} onClick={() => setAdding(true)}>नवीन सभा</Button>;
  return (
    <>
      <PageHeader title="सभा नोंदणी" subtitle="सभा व्यवस्थापन" description="ग्रामसभा, मासिक, विशेष व महिला सभा — सूचना, उपस्थिती, ठराव व कार्यवृत्त. याच सभा मोबाईल ॲपमध्येही दिसतात." actions={add} />
      <Tabs className="mb-4 flex-wrap" value={type} onChange={setType} tabs={[{ key: 'all', label: 'सर्व', count: list?.length }, ...types.map((t) => ({ key: t.value, label: t.label, count: list?.filter((s) => s.type === t.value).length }))]} />
      {!list ? <Skeleton className="h-48 w-full" /> : rows.length === 0 ? <EmptyState icon={CalendarDays} title="सभा नोंदवलेली नाही" action={add} /> : (
        <ReportTable
          caption="सभांची यादी"
          rowKey={(i) => rows[i].id}
          heads={['दिनांक', 'वेळ', 'प्रकार', 'सभेचे नाव', 'ठिकाण', { label: 'उपस्थिती', n: true }, 'स्थिती', '']}
          rows={rows.map((s) => [dmy(s.date), s.time, s.typeLabel, <b key="t" className="text-slate-900">{s.title}</b>, s.venue, s.presentCount, <Badge key="s" tone={SABHA_STATUS[s.status]?.[1]} dot>{SABHA_STATUS[s.status]?.[0]}</Badge>, <Button key="o" size="sm" variant="secondary" onClick={() => nav(`/gp/sabha/meetings/${s.id}`)}>उघडा</Button>])}
        />
      )}
      {adding && <SabhaForm api={api} types={types} onClose={() => setAdding(false)} onSaved={(s) => nav(`/gp/sabha/meetings/${s.id}`)} />}
    </>
  );
}

export default function SabhaPage() {
  return <RequireGp><Screen /></RequireGp>;
}
