import { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { depreciationRatesApi } from '../api/depreciationRates';
import { mastersApi } from '../api/masters';
import { useAuth } from '../context/AuthContext';
import PageHeader from '../components/layout/PageHeader';
import DataTable from '../components/DataTable';
import RowActions from '../components/RowActions';
import DetailList from '../components/DetailList';
import { Badge, Button, Drawer, FormField, Input, NativeSelect, Select, StatusBadge } from '../components/ui';
import useForm from '../utils/useForm';
import useCrud from '../utils/useCrud';
import { notifySuccess, showApiError } from '../utils/notify';
import { toMarathiDigits } from '../utils/marathi';

const MODULE = 'depreciation-rate';
const FORM_ID = 'dep-form';
const EMPTY = { id: 0, fromAge: '', toAge: '', milkatTypeId: '', percentage: '', calculationValue: '' };
const ageRange = (r) => `${toMarathiDigits(r.fromAge)} – ${toMarathiDigits(r.toAge)} वर्षे`;
const dec = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
const autoCalc = (pct) => (pct === '' || Number.isNaN(Number(pct)) ? '' : String(Number((Number(pct) / 100).toFixed(4))));

function RateBar({ rate }) {
  const pct = Math.max(0, Math.min(100, Number(rate) || 0));
  return (
    <div className="flex items-center justify-end gap-3">
      <div className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-slate-100 sm:block dark:bg-slate-800" aria-hidden="true">
        <div className="h-full rounded-full bg-brand-500" style={{ width: `${pct}%` }} />
      </div>
      <span className="w-14 text-right font-semibold text-slate-900 tabular-nums dark:text-white">{toMarathiDigits(rate)}%</span>
    </div>
  );
}

export default function DepreciationRatePage() {
  const { can } = useAuth();
  const [drawer, setDrawer] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [types, setTypes] = useState([]);
  const [typeFilter, setTypeFilter] = useState('');
  const calcTouched = useRef(false);
  const crud = useCrud(depreciationRatesApi, (r) => `${r.milkatType?.name || ''} ${r.fromAge}-${r.toAge}`);
  const form = useForm(EMPTY, {
    fromAge: { required: true, rule: 'number' },
    toAge: { required: true, rule: 'number', custom: (v, all) => (all.fromAge !== '' && Number(v) < Number(all.fromAge) ? '*"पर्यंत" वय "पासून" पेक्षा कमी नसावे' : null) },
    milkatTypeId: { required: true },
    percentage: { required: true, rule: 'decimal', custom: (v) => (Number(v) > 100 ? '*टक्केवारी १०० पेक्षा जास्त नसावी' : null) },
    calculationValue: { required: true, rule: 'decimal4', message: '*योग्य मूल्य भरा (उदा. 0.85)' },
  });
  const v = form.values;

  useEffect(() => {
    mastersApi.options('milkat-type').then((l) => setTypes(l.map((m) => ({ value: String(m.id), label: m.name })))).catch(() => setTypes([]));
  }, []);

  const openAdd = () => {
    calcTouched.current = false;
    form.reset({ ...EMPTY, milkatTypeId: typeFilter || '' });
    setDrawer('form');
  };

  const openEdit = async (row) => {
    try {
      const d = await depreciationRatesApi.get(row.id);
      const s = (x) => (x === null || x === undefined ? '' : String(x));
      calcTouched.current = s(d.calculationValue) !== autoCalc(s(d.percentage));
      form.reset({ id: d.id, fromAge: s(d.fromAge), toAge: s(d.toAge), milkatTypeId: s(d.milkatTypeId ?? d.milkatType?.id), percentage: s(d.percentage), calculationValue: s(d.calculationValue) });
      setDrawer('form');
    } catch (err) {
      showApiError(err);
    }
  };

  const openView = async (row) => {
    try {
      setViewing(await depreciationRatesApi.get(row.id));
      setDrawer('view');
    } catch (err) {
      showApiError(err);
    }
  };

  const onPercentage = (e) => {
    const pct = dec(e.target.value);
    form.setField('percentage', pct);
    if (!calcTouched.current) form.setField('calculationValue', autoCalc(pct));
  };

  const save = async () => {
    if (!form.validate()) return;
    const body = {
      fromAge: Number(v.fromAge),
      toAge: Number(v.toAge),
      milkatTypeId: Number(v.milkatTypeId),
      percentage: Number(v.percentage),
      calculationValue: Number(v.calculationValue),
    };
    const ok = await form.submit(() => (v.id ? depreciationRatesApi.update(v.id, body) : depreciationRatesApi.create(body)));
    if (ok) {
      notifySuccess(v.id ? 'घसारा दर अद्ययावत केला' : 'घसारा दर जोडला');
      setDrawer(null);
      crud.reload();
    }
  };

  const columns = [
    { header: 'अ.क्रं.', serial: true, sortKey: 'id', className: 'w-16' },
    { header: 'इमारतीचा प्रकार (Building type)', render: (r) => <Badge>{r.milkatType?.name || '—'}</Badge>, excel: (r) => r.milkatType?.name },
    { header: 'इमारतीचे वय (Age)', key: 'fromAge', sortKey: 'fromAge', render: (r) => <span className="font-medium text-slate-900 dark:text-white">{ageRange(r)}</span>, excel: (r) => `${r.fromAge}-${r.toAge}` },
    { header: 'टक्केवारी (%)', key: 'percentage', sortKey: 'percentage', align: 'right', render: (r) => <RateBar rate={r.percentage} /> },
    { header: 'गणना मूल्य (Calc. value)', key: 'calculationValue', sortKey: 'calculationValue', align: 'right', render: (r) => <span className="font-mono tabular-nums">{r.calculationValue}</span> },
    { header: 'स्थिती', key: 'isActive', render: (r) => <StatusBadge active={r.isActive} />, excel: (r) => (r.isActive ? 'Active' : 'Inactive') },
    { header: 'कृती', export: false, align: 'right', render: (r) => <RowActions module={MODULE} row={r} onView={openView} onEdit={openEdit} onToggle={crud.toggle} onDelete={crud.remove} /> },
  ];

  return (
    <>
      <PageHeader
        title="घसारा दर"
        subtitle="Depreciation rates"
        description="इमारतीच्या प्रकार व वयानुसार घसारा टक्केवारी"
        actions={can(MODULE, 'create') && <Button icon={Plus} onClick={openAdd}>घसारा दर माहिती जोडा</Button>}
      />

      <DataTable
        columns={columns}
        fetcher={depreciationRatesApi.list}
        params={{ milkatTypeId: typeFilter }}
        filters={<Select className="w-full sm:w-56" aria-label="Building type filter" placeholder="सर्व इमारत प्रकार" options={types} value={typeFilter} onChange={setTypeFilter} />}
        reloadKey={crud.reloadKey}
        excelName="घसारा दर"
        caption="Depreciation rates"
      />

      <Drawer
        open={drawer === 'form'}
        onClose={() => setDrawer(null)}
        title={v.id ? 'घसारा दर बदला' : 'नवीन घसारा दर'}
        description="एकाच इमारत प्रकारासाठी वयोगट एकमेकांवर येऊ नयेत."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrawer(null)}>रद्द करा</Button>
            <Button type="submit" form={FORM_ID} loading={form.saving}>साठवा (Save)</Button>
          </>
        }
      >
        <form id={FORM_ID} noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="flex flex-col gap-5">
          <FormField id="milkatTypeId" label="इमारतीचा प्रकार (Building type)" required error={form.errors.milkatTypeId}>
            <NativeSelect id="milkatTypeId" data-autofocus placeholder="निवडा" options={types} value={v.milkatTypeId} error={form.errors.milkatTypeId} onChange={(e) => form.setField('milkatTypeId', e.target.value)} />
          </FormField>
          <div className="grid gap-5 sm:grid-cols-2">
            <FormField id="fromAge" label="वय पासून (Age from, वर्षे)" required error={form.errors.fromAge}>
              <Input id="fromAge" inputMode="numeric" value={v.fromAge} error={form.errors.fromAge} onChange={(e) => form.setField('fromAge', e.target.value.replace(/\D/g, ''))} placeholder="0" />
            </FormField>
            <FormField id="toAge" label="वय पर्यंत (Age to, वर्षे)" required error={form.errors.toAge}>
              <Input id="toAge" inputMode="numeric" value={v.toAge} error={form.errors.toAge} onChange={(e) => form.setField('toAge', e.target.value.replace(/\D/g, ''))} placeholder="2" />
            </FormField>
            <FormField id="percentage" label="टक्केवारी (Percentage)" required error={form.errors.percentage} hint="० – १००">
              <Input id="percentage" inputMode="decimal" value={v.percentage} error={form.errors.percentage} onChange={onPercentage} placeholder="85" />
            </FormField>
            <FormField id="calculationValue" label="गणना मूल्य (Calculation value)" required error={form.errors.calculationValue} hint="आपोआप = टक्केवारी ÷ १०० (बदलता येते)">
              <Input
                id="calculationValue"
                inputMode="decimal"
                className="font-mono"
                value={v.calculationValue}
                error={form.errors.calculationValue}
                onChange={(e) => {
                  calcTouched.current = true;
                  form.setField('calculationValue', dec(e.target.value));
                }}
                placeholder="0.85"
              />
            </FormField>
          </div>
        </form>
      </Drawer>

      <Drawer open={drawer === 'view' && Boolean(viewing)} onClose={() => setDrawer(null)} title={viewing ? `${viewing.milkatType?.name || ''} · ${ageRange(viewing)}` : ''} description="घसारा दर माहिती">
        {viewing && (
          <DetailList
            items={[
              { label: 'इमारतीचा प्रकार', value: viewing.milkatType?.name },
              { label: 'स्थिती', value: <StatusBadge active={viewing.isActive} /> },
              { label: 'वय पासून', value: toMarathiDigits(viewing.fromAge) },
              { label: 'वय पर्यंत', value: toMarathiDigits(viewing.toAge) },
              { label: 'टक्केवारी', value: `${toMarathiDigits(viewing.percentage)}%` },
              { label: 'गणना मूल्य', value: viewing.calculationValue },
            ]}
          />
        )}
      </Drawer>
    </>
  );
}
