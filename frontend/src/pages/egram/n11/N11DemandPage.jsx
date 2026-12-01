import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import DataTable from '../../../components/DataTable';
import RowActions from '../../../components/RowActions';
import RequireGp from '../../../components/egram/RequireGp';
import { Badge, Button, Drawer, FormField, Input, Select, Textarea } from '../../../components/ui';
import useForm from '../../../utils/useForm';
import useCrud from '../../../utils/useCrud';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { rs, useFinancialYears } from '../../../utils/egramPrint';

const MODULE = 'legacy-44';
const FORM_ID = 'n11-demand-form';
const EMPTY = { id: 0, demandantId: '', financialYearId: '', authority: '', old: '', current: '', remarks: '' };
const BALANCE = [
  { value: 'pending', label: 'बाकी असलेल्या' },
  { value: 'paid', label: 'पूर्ण वसूल' },
];
const dec = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
const s = (v) => (v === null || v === undefined ? '' : String(v));

/** किरकोळ कर मागणी — नमुना ११ yearly demand per demandant. */
function Screen() {
  const { can } = useAuth();
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n11(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [demandants, setDemandants] = useState([]);
  const [types, setTypes] = useState([]);
  const [f, setF] = useState({ financialYearId: '', typeId: '', balance: '' });
  const [open, setOpen] = useState(false);
  const [hint, setHint] = useState(null);
  const crud = useCrud(api, (r) => `${r.name} (${r.financialYear})`);
  const form = useForm(EMPTY, { demandantId: { required: true }, financialYearId: { required: true }, old: { rule: 'decimal' }, current: { required: true, rule: 'decimal' } });
  const v = form.values;

  // no year is pre-selected: the list opens on every year; a new entry starts in the current year
  const curFy = String((years.find((y) => y.isCurrent) || years[0])?.value || '');
  useEffect(() => {
    egramApi.master(gp.id, 'n11-demandants').options().then((l) => setDemandants(l.map((d) => ({ value: d.id, label: d.label })))).catch(() => {});
    egramApi.master(gp.id, 'n11-types').options().then((l) => setTypes(l.map((t) => ({ value: t.id, label: t.label })))).catch(() => {});
  }, [gp.id]);

  // suggest this year's rate and last year's balance when adding
  useEffect(() => {
    if (!open || v.id || !v.demandantId || !v.financialYearId) return;
    api
      .suggest(v.demandantId, v.financialYearId)
      .then((d) => {
        setHint(d);
        form.setField('old', s(d.old));
        if (d.current !== null) form.setField('current', s(d.current));
      })
      .catch(() => setHint(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, v.id, v.demandantId, v.financialYearId]);

  const openAdd = () => {
    setHint(null);
    form.reset({ ...EMPTY, financialYearId: f.financialYearId || curFy });
    setOpen(true);
  };
  const openEdit = async (row) => {
    try {
      const d = await api.get(row.id);
      setHint(null);
      form.reset({ id: d.id, demandantId: s(d.demandantId), financialYearId: s(d.financialYearId), authority: d.authority || '', old: s(d.old), current: s(d.current), remarks: d.remarks || '' });
      setOpen(true);
    } catch (err) {
      showApiError(err);
    }
  };
  const save = async () => {
    if (!form.validate()) return;
    const body = { demandantId: Number(v.demandantId), financialYearId: Number(v.financialYearId), authority: v.authority || null, old: Number(v.old) || 0, current: Number(v.current) || 0, remarks: v.remarks || null };
    const done = await form.submit(() => (v.id ? api.update(v.id, body) : api.create(body)));
    if (done) {
      notifySuccess(v.id ? 'किरकोळ मागणी अद्ययावत केली' : 'किरकोळ मागणी नोंदवली');
      setOpen(false);
      crud.reload();
    }
  };

  const columns = [
    { header: 'अ.क्रं.', serial: true, className: 'w-14' },
    { header: 'मागणीदार क्र.', key: 'demandantNo', sortKey: 'demandantNo' },
    { header: 'नाव', key: 'name', sortKey: 'name', render: (r) => <span className="font-medium text-slate-900">{r.name}</span> },
    { header: 'मागणीचे स्वरूप', key: 'type', sortKey: 'type' },
    { header: 'वर्ष', key: 'financialYear' },
    { header: 'मागील बाकी', key: 'old', align: 'right', render: (r) => rs(r.old) },
    { header: 'चालू रक्कम', key: 'current', align: 'right', render: (r) => rs(r.current) },
    { header: 'एकूण', key: 'total', sortKey: 'total', align: 'right', render: (r) => <b className="tabular-nums">{rs(r.total)}</b> },
    { header: 'वसूल', key: 'collected', align: 'right', render: (r) => <span className="text-emerald-700">{rs(r.collected)}</span> },
    { header: 'बाकी', key: 'pending', align: 'right', render: (r) => (r.pending > 0 ? <Badge tone="warning">{rs(r.pending)}</Badge> : <Badge tone="success">पूर्ण</Badge>) },
    { header: 'कृती', export: false, align: 'right', render: (r) => <RowActions module={MODULE} row={r} onEdit={openEdit} onDelete={r.collected ? undefined : crud.remove} /> },
  ];
  const set = (k) => (x) => setF((o) => ({ ...o, [k]: x ? String(x) : '' }));

  return (
    <>
      <PageHeader title="किरकोळ कर मागणी" subtitle="नमुना क्रमांक ११" description="मागणीदारनिहाय वार्षिक किरकोळ मागणी (मागील बाकी + चालू रक्कम)" actions={can(MODULE, 'create') && <Button icon={Plus} onClick={openAdd}>मागणी जोडा</Button>} />
      <DataTable
        columns={columns}
        fetcher={api.list}
        params={f}
        reloadKey={crud.reloadKey}
        excelName="नमुना ११ किरकोळ मागणी"
        caption="Miscellaneous demand"
        searchPlaceholder="नाव, क्रमांक…"
        emptyTitle="या वर्षासाठी किरकोळ मागणी नाही"
        emptyAction={can(MODULE, 'create') && <Button icon={Plus} variant="secondary" onClick={openAdd}>मागणी जोडा</Button>}
        filters={
          <>
            <Select className="w-full sm:w-36" aria-label="आर्थिक वर्ष" options={years} value={f.financialYearId} placeholder="सर्व वर्षे" onChange={set('financialYearId')} />
            <Select className="w-full sm:w-52" aria-label="मागणीचे स्वरूप" placeholder="सर्व प्रकार" options={types} value={f.typeId} onChange={set('typeId')} />
            <Select className="w-full sm:w-44" aria-label="बाकी" placeholder="सर्व मागण्या" options={BALANCE} value={f.balance} onChange={set('balance')} />
          </>
        }
      />
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title={v.id ? 'किरकोळ मागणी — बदल' : 'नवीन किरकोळ मागणी'}
        description="चालू रक्कम त्या वर्षाच्या कर दरावरून व मागील बाकी गेल्या वर्षाच्या न भरलेल्या रकमेवरून सुचवली जाते."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>रद्द करा</Button>
            <Button type="submit" form={FORM_ID} loading={form.saving}>साठवा</Button>
          </>
        }
      >
        <form id={FORM_ID} noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="grid gap-5 sm:grid-cols-2">
          <FormField id="n11-fy" label="आर्थिक वर्ष" required error={form.errors.financialYearId}>
            <Select id="n11-fy" options={years} value={v.financialYearId} error={form.errors.financialYearId} isClearable={false} isDisabled={Boolean(v.id)} onChange={(x) => form.setField('financialYearId', String(x))} />
          </FormField>
          <FormField id="n11-auth" label="मागणीचा प्राधिकार">
            <Input id="n11-auth" value={v.authority} maxLength={150} placeholder="उदा. ठराव क्र. १२" onChange={(e) => form.setField('authority', e.target.value)} />
          </FormField>
          <FormField id="n11-dem" label="मागणीदार" required error={form.errors.demandantId} className="sm:col-span-2">
            <Select id="n11-dem" options={demandants} value={v.demandantId} error={form.errors.demandantId} isClearable={false} isDisabled={Boolean(v.id)} onChange={(x) => form.setField('demandantId', String(x))} />
          </FormField>
          <FormField id="n11-old" label="मागील बाकी (₹)" error={form.errors.old} hint={hint ? `गेल्या वर्षाची बाकी: ${rs(hint.old)}` : undefined}>
            <Input id="n11-old" inputMode="decimal" value={v.old} error={form.errors.old} onChange={(e) => form.setField('old', dec(e.target.value))} />
          </FormField>
          <FormField id="n11-cur" label="चालू रक्कम (₹)" required error={form.errors.current} hint={hint && !v.id ? (hint.rateFound ? `या वर्षाचा दर: ${rs(hint.current)}` : 'या वर्षाचा कर दर नोंदवलेला नाही') : undefined}>
            <Input id="n11-cur" inputMode="decimal" value={v.current} error={form.errors.current} onChange={(e) => form.setField('current', dec(e.target.value))} />
          </FormField>
          <p className="text-sm text-slate-600 sm:col-span-2">
            एकूण: <b className="text-slate-900">{rs((Number(v.old) || 0) + (Number(v.current) || 0))}</b>
          </p>
          <FormField id="n11-rem" label="शेरा" className="sm:col-span-2">
            <Textarea id="n11-rem" rows={2} maxLength={500} value={v.remarks} onChange={(e) => form.setField('remarks', e.target.value)} />
          </FormField>
        </form>
      </Drawer>
    </>
  );
}

export default function N11DemandPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
