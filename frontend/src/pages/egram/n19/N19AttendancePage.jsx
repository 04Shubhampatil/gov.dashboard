import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import DataTable from '../../../components/DataTable';
import RowActions from '../../../components/RowActions';
import RequireGp from '../../../components/egram/RequireGp';
import { Badge, Button, Drawer, FormField, Input, Select } from '../../../components/ui';
import cn from '../../../components/ui/cn';
import useForm from '../../../utils/useForm';
import useCrud from '../../../utils/useCrud';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { thisMonth } from '../n5/shared';

const MODULE = 'legacy-44';
const FORM_ID = 'n19-att-form';
const MONTHS_MR = ['जानेवारी', 'फेब्रुवारी', 'मार्च', 'एप्रिल', 'मे', 'जून', 'जुलै', 'ऑगस्ट', 'सप्टेंबर', 'ऑक्टोबर', 'नोव्हेंबर', 'डिसेंबर'];
export const monthLabel = (m) => (m ? `${MONTHS_MR[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}` : '');
const daysIn = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).getUTCDate(); };

/** रोजंदारीवरील मजुरांची हजेरी — one record per worker and month, ticked day by day. */
function Screen() {
  const { can } = useAuth();
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n19(gp.id).attendance, [gp.id]);
  const workersApi = useMemo(() => egramApi.master(gp.id, 'n19-workers'), [gp.id]);
  const [month, setMonth] = useState(''); // no month pre-selected: every month is listed
  const [workers, setWorkers] = useState([]);
  const [open, setOpen] = useState(false);
  const crud = useCrud(api, (r) => `${r.worker} — ${monthLabel(r.month)}`);
  const form = useForm({ id: 0, workerId: '', month: '', work: '', days: [] }, { workerId: { required: true }, month: { required: true }, work: { required: true } });
  const v = form.values;

  useEffect(() => {
    workersApi.options().then((l) => setWorkers(l.map((w) => ({ value: w.id, label: w.label })))).catch(() => setWorkers([]));
  }, [workersApi]);

  const n = v.month ? daysIn(v.month) : 31;
  const toggle = (d) => form.setField('days', v.days.includes(d) ? v.days.filter((x) => x !== d) : [...v.days, d].sort((a, b) => a - b));
  const openAdd = () => { form.reset({ id: 0, workerId: '', month: month || thisMonth(), work: '', days: [] }); setOpen(true); };
  const openEdit = async (row) => {
    try {
      const d = await api.get(row.id);
      form.reset({ id: d.id, workerId: String(d.workerId), month: d.month, work: d.work, days: d.days });
      setOpen(true);
    } catch (err) {
      showApiError(err);
    }
  };
  const save = async () => {
    if (!form.validate()) return;
    const body = { workerId: Number(v.workerId), month: v.month, work: v.work, days: v.days.filter((d) => d <= n) };
    const done = await form.submit(() => (v.id ? api.update(v.id, body) : api.create(body)));
    if (done) {
      notifySuccess('हजेरी साठवली');
      setOpen(false);
      crud.reload();
    }
  };

  const columns = [
    { header: 'मजुराचे नाव', key: 'worker', sortKey: 'worker', render: (r) => <span className="font-medium text-slate-900">{r.worker}</span> },
    { header: 'पदनाम', key: 'post' },
    { header: 'महीना', key: 'month', sortKey: 'month', render: (r) => monthLabel(r.month), excel: (r) => monthLabel(r.month) },
    { header: 'कामाचे वर्णन', key: 'work' },
    { header: 'हजर दिवस', key: 'present', sortKey: 'present', align: 'right', render: (r) => <b className="tabular-nums">{r.present}</b> },
    { header: 'हजर दिनांक', key: 'days', render: (r) => <span className="text-xs text-slate-600">{r.days.join(', ')}</span>, excel: (r) => r.days.join(', ') },
    { header: 'पगार', key: 'paidVoucher', render: (r) => (r.paidVoucher ? <Badge tone="success">व्हा. {r.paidVoucher}</Badge> : <Badge tone="warning">बाकी</Badge>), excel: (r) => (r.paidVoucher ? `व्हा. ${r.paidVoucher}` : 'बाकी') },
    { header: 'कृती', export: false, align: 'right', render: (r) => <RowActions module={MODULE} row={r} onEdit={r.paidVoucher ? undefined : openEdit} onDelete={r.paidVoucher ? undefined : crud.remove} /> },
  ];

  return (
    <>
      <PageHeader title="रोजंदारीवरील मजुरांची हजेरी" subtitle="नमुना क्रमांक १९" description="प्रत्येक मजुराची महिन्याची हजेरी; पगार दिलेली हजेरी बदलता येत नाही" actions={can(MODULE, 'create') && <Button icon={Plus} onClick={openAdd}>हजेरी जोडा</Button>} />
      <DataTable
        columns={columns}
        fetcher={api.list}
        params={{ month }}
        reloadKey={crud.reloadKey}
        excelName="नमुना १९ हजेरी"
        caption="Attendance"
        searchPlaceholder="मजूर, काम…"
        emptyTitle="या महिन्याची हजेरी नाही"
        emptyAction={can(MODULE, 'create') && <Button icon={Plus} variant="secondary" onClick={openAdd}>हजेरी जोडा</Button>}
        filters={<Input type="month" aria-label="महिना" className="w-full sm:w-44" value={month} onChange={(e) => setMonth(e.target.value)} />}
      />

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        width="max-w-2xl"
        title={v.id ? 'हजेरी — बदल' : 'मजुरांची हजेरी'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>रद्द करा</Button>
            <Button type="submit" form={FORM_ID} loading={form.saving}>साठवा</Button>
          </>
        }
      >
        <form id={FORM_ID} noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="grid gap-5 sm:grid-cols-2">
          <FormField id="h-worker" label="मजुराचे नाव" required error={form.errors.workerId} className="sm:col-span-2">
            <Select id="h-worker" options={workers} value={v.workerId} error={form.errors.workerId} isClearable={false} placeholder={workers.length ? undefined : "आधी 'रोजंदारीवरील कर्मचाऱ्यांची माहिती' भरा"} onChange={(x) => form.setField('workerId', String(x))} />
          </FormField>
          <FormField id="h-month" label="महीना" required error={form.errors.month}><Input id="h-month" type="month" value={v.month} error={form.errors.month} onChange={(e) => form.setField('month', e.target.value)} /></FormField>
          <FormField id="h-work" label="कामाचे वर्णन" required error={form.errors.work}><Input id="h-work" value={v.work} error={form.errors.work} maxLength={255} onChange={(e) => form.setField('work', e.target.value)} /></FormField>
          <FormField id="h-days" label={`हजर दिवस — ${v.days.filter((d) => d <= n).length} / ${n}`} required error={form.errors.days} className="sm:col-span-2">
            <div className="mb-2 flex gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => form.setField('days', Array.from({ length: n }, (_, i) => i + 1))}>सर्व हजर</Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => form.setField('days', [])}>सर्व काढा</Button>
            </div>
            <div className="grid grid-cols-7 gap-1.5 sm:grid-cols-[repeat(16,minmax(0,1fr))]" role="group" aria-label="हजर दिवस">
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => {
                const on = v.days.includes(d);
                const off = d > n;
                return (
                  <button key={d} type="button" disabled={off} aria-pressed={on} aria-label={`दिनांक ${d}`} onClick={() => toggle(d)}
                    className={cn('h-9 rounded-md border text-sm font-medium tabular-nums transition-colors', off ? 'border-transparent text-slate-300' : on ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400')}>
                    {d}
                  </button>
                );
              })}
            </div>
          </FormField>
        </form>
      </Drawer>
    </>
  );
}

export default function N19AttendancePage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
