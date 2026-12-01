import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { lightWaterTaxesApi } from '../api/lightWaterTaxes';
import { financialYearsApi } from '../api/financialYears';
import { geoApi } from '../api/geo';
import { useAuth } from '../context/AuthContext';
import PageHeader from '../components/layout/PageHeader';
import DataTable from '../components/DataTable';
import RowActions from '../components/RowActions';
import DetailList from '../components/DetailList';
import { Badge, Button, Drawer, FormField, Input, NativeSelect, Select, Skeleton } from '../components/ui';
import useCrud from '../utils/useCrud';
import { geoOption } from '../utils/useGeo';
import { RULES } from '../utils/validation';
import { notifySuccess, showApiError } from '../utils/notify';
import { toMarathiDigits } from '../utils/marathi';
import cn from '../components/ui/cn';

const MODULE = 'light-water-tax';
const FORM_ID = 'lwt-form';
const TYPES = [
  { value: 'arogya', label: 'आरोग्य कर' },
  { value: 'light', label: 'दिवाबत्ती कर' },
];
const typeLabel = (t) => TYPES.find((x) => x.value === t)?.label || t;
const cellKey = (type, slab, f) => `${type}:${slab.fromSqft}-${slab.toSqft}:${f}`;
const cleanDecimal = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
const money = (n) => (n === null || n === undefined || n === '' ? <span className="text-slate-400">—</span> : <span className="tabular-nums">₹ {Number(n).toLocaleString('en-IN')}</span>);
const date = (d) => (d ? String(d).slice(0, 10) : '');

export default function LightWaterTaxPage() {
  const { can } = useAuth();
  const [years, setYears] = useState([]);
  const [districts, setDistricts] = useState([]);
  const [slabs, setSlabs] = useState(null);
  const [filters, setFilters] = useState({ districtId: '', financialYearId: '', taxType: '' });
  const [drawer, setDrawer] = useState(null);
  const [head, setHead] = useState({ districtId: '', financialYearId: '', resolutionDate: '', resolutionNo: '' });
  const [cells, setCells] = useState({});
  const [errors, setErrors] = useState({});
  const [current, setCurrent] = useState(null);
  const [saving, setSaving] = useState(false);
  const [loadingExisting, setLoadingExisting] = useState(false);
  const crud = useCrud(lightWaterTaxesApi, (r) => `${typeLabel(r.taxType)} · ${r.fromSqft}-${r.toSqft}`);

  useEffect(() => {
    financialYearsApi.options().then((y) => setYears(y.map((x) => ({ value: x.id, label: x.label + (x.isCurrent ? ' (चालू)' : ''), isCurrent: x.isCurrent })))).catch(() => {});
    geoApi.districts().then((d) => setDistricts(d.sort((a, b) => a.nameEn.localeCompare(b.nameEn)).map(geoOption))).catch(() => {});
    lightWaterTaxesApi.slabs().then(setSlabs).catch(() => setSlabs([]));
  }, []);

  // preload existing rates (and resolution) for district + year
  useEffect(() => {
    if (drawer !== 'bulk' || !head.districtId || !head.financialYearId) return;
    setLoadingExisting(true);
    lightWaterTaxesApi
      .list({ districtId: head.districtId, financialYearId: head.financialYearId, limit: 1000 })
      .then(({ data }) => {
        const map = {};
        data.forEach((r) => {
          map[cellKey(r.taxType, r, 'min')] = r.minRate ?? '';
          map[cellKey(r.taxType, r, 'max')] = r.maxRate ?? '';
        });
        setCells(map);
        if (data[0]) setHead((h) => ({ ...h, resolutionDate: h.resolutionDate || date(data[0].resolutionDate), resolutionNo: h.resolutionNo || data[0].resolutionNo || '' }));
      })
      .catch(() => setCells({}))
      .finally(() => setLoadingExisting(false));
  }, [drawer, head.districtId, head.financialYearId]);

  const setHeadField = (k, v) => {
    setHead((h) => ({ ...h, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const setCell = (k, v) => {
    setCells((c) => ({ ...c, [k]: cleanDecimal(v) }));
    setErrors((e) => ({ ...e, [k]: undefined, grid: undefined }));
  };

  const openBulk = () => {
    setHead({ districtId: filters.districtId || '', financialYearId: years.find((y) => y.isCurrent)?.value || '', resolutionDate: '', resolutionNo: '' });
    setCells({});
    setErrors({});
    setDrawer('bulk');
  };

  const validateHead = (h) => {
    const errs = {};
    if (!h.districtId) errs.districtId = 'जिल्हा निवडा';
    if (!h.financialYearId) errs.financialYearId = 'आर्थिक वर्ष निवडा';
    if (!h.resolutionDate) errs.resolutionDate = 'ठराव दिनांक भरा';
    if (!String(h.resolutionNo || '').trim()) errs.resolutionNo = 'ठराव क्रमांक भरा';
    return errs;
  };

  const checkPair = (errs, kMin, kMax, min, max) => {
    const filled = (x) => x !== undefined && x !== '';
    if (filled(min) || filled(max)) {
      if (!filled(min)) errs[kMin] = 'आवश्यक';
      if (!filled(max)) errs[kMax] = 'आवश्यक';
    }
    if (filled(min) && !RULES.decimal.test(String(min))) errs[kMin] = 'अवैध';
    if (filled(max) && !RULES.decimal.test(String(max))) errs[kMax] = 'अवैध';
    if (filled(min) && filled(max) && Number(min) > Number(max)) errs[kMax] = 'कमाल < किमान';
  };

  const saveBulk = async () => {
    const errs = validateHead(head);
    const rates = [];
    TYPES.forEach((t) =>
      (slabs || []).forEach((s) => {
        const kMin = cellKey(t.value, s, 'min');
        const kMax = cellKey(t.value, s, 'max');
        checkPair(errs, kMin, kMax, cells[kMin], cells[kMax]);
        if (cells[kMin] !== undefined && cells[kMin] !== '' && cells[kMax] !== undefined && cells[kMax] !== '') {
          rates.push({ taxType: t.value, fromSqft: s.fromSqft, toSqft: s.toSqft, minRate: Number(cells[kMin]), maxRate: Number(cells[kMax]) });
        }
      })
    );
    if (!rates.length && !Object.keys(errs).some((k) => k.includes(':'))) errs.grid = 'किमान एका क्षेत्रफळ गटासाठी किमान व कमाल दर भरा';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      const res = await lightWaterTaxesApi.bulk({
        districtId: Number(head.districtId),
        financialYearId: Number(head.financialYearId),
        resolutionDate: head.resolutionDate,
        resolutionNo: head.resolutionNo.trim(),
        rates,
      });
      notifySuccess(`${res?.saved ?? rates.length} दर साठवले`);
      setDrawer(null);
      crud.reload();
    } catch (err) {
      showApiError(err);
    } finally {
      setSaving(false);
    }
  };

  const openEdit = async (row) => {
    try {
      const d = await lightWaterTaxesApi.get(row.id);
      setCurrent(d);
      setHead({ districtId: d.districtId, financialYearId: d.financialYearId, resolutionDate: date(d.resolutionDate), resolutionNo: d.resolutionNo || '' });
      setCells({ min: d.minRate ?? '', max: d.maxRate ?? '' });
      setErrors({});
      setDrawer('edit');
    } catch (err) {
      showApiError(err);
    }
  };

  const openView = async (row) => {
    try {
      setCurrent(await lightWaterTaxesApi.get(row.id));
      setDrawer('view');
    } catch (err) {
      showApiError(err);
    }
  };

  const saveEdit = async () => {
    const errs = validateHead(head);
    checkPair(errs, 'min', 'max', cells.min, cells.max);
    if (cells.min === '' || cells.min === undefined) errs.min = 'आवश्यक';
    if (cells.max === '' || cells.max === undefined) errs.max = 'आवश्यक';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      await lightWaterTaxesApi.update(current.id, { resolutionDate: head.resolutionDate, resolutionNo: head.resolutionNo.trim(), minRate: Number(cells.min), maxRate: Number(cells.max) });
      notifySuccess('दर अद्ययावत केला');
      setDrawer(null);
      crud.reload();
    } catch (err) {
      showApiError(err);
    } finally {
      setSaving(false);
    }
  };

  const rateInput = (k, label) => (
    <div>
      <Input inputMode="decimal" aria-label={label} placeholder="0.00" className="h-9 text-right tabular-nums" error={errors[k]} value={cells[k] ?? ''} onChange={(e) => setCell(k, e.target.value)} />
      {errors[k] && <p className="mt-1 text-right text-[11px] text-rose-600">{errors[k]}</p>}
    </div>
  );

  const headFields = (lockLocation) => (
    <div className="grid gap-5 sm:grid-cols-2">
      <FormField id="lwtDistrict" label="जिल्हा (District)" required error={errors.districtId}>
        <Select id="lwtDistrict" options={districts} value={head.districtId} isDisabled={lockLocation} error={errors.districtId} onChange={(v) => setHeadField('districtId', v)} />
      </FormField>
      <FormField id="lwtYear" label="आर्थिक वर्ष" required error={errors.financialYearId}>
        <NativeSelect id="lwtYear" placeholder="निवडा" options={years} value={head.financialYearId} disabled={lockLocation} error={errors.financialYearId} onChange={(e) => setHeadField('financialYearId', e.target.value)} />
      </FormField>
      <FormField id="lwtResDate" label="ठराव दिनांक (Resolution date)" required error={errors.resolutionDate}>
        <Input id="lwtResDate" type="date" value={head.resolutionDate} error={errors.resolutionDate} onChange={(e) => setHeadField('resolutionDate', e.target.value)} />
      </FormField>
      <FormField id="lwtResNo" label="ठराव क्रमांक (Resolution no.)" required error={errors.resolutionNo}>
        <Input id="lwtResNo" value={head.resolutionNo} error={errors.resolutionNo} onChange={(e) => setHeadField('resolutionNo', e.target.value)} />
      </FormField>
    </div>
  );

  const columns = [
    { header: 'अ.क्रं.', serial: true, sortKey: 'id', className: 'w-16' },
    { header: 'District', render: (r) => r.district?.nameMr || r.district?.nameEn, excel: (r) => r.district?.nameEn },
    { header: 'Type', key: 'taxType', render: (r) => <Badge tone={r.taxType === 'arogya' ? 'success' : 'warning'}>{typeLabel(r.taxType)}</Badge>, excel: (r) => typeLabel(r.taxType) },
    { header: 'Year', render: (r) => <Badge>{r.financialYear?.label}</Badge>, excel: (r) => r.financialYear?.label },
    { header: 'From sq.ft', key: 'fromSqft', sortKey: 'fromSqft', align: 'right', render: (r) => <span className="tabular-nums">{toMarathiDigits(r.fromSqft)}</span> },
    { header: 'To sq.ft', key: 'toSqft', sortKey: 'toSqft', align: 'right', render: (r) => <span className="tabular-nums">{toMarathiDigits(r.toSqft)}</span> },
    { header: 'Min', key: 'minRate', sortKey: 'minRate', align: 'right', render: (r) => money(r.minRate) },
    { header: 'Max', key: 'maxRate', sortKey: 'maxRate', align: 'right', render: (r) => money(r.maxRate) },
    { header: 'कृती', export: false, align: 'right', render: (r) => <RowActions module={MODULE} row={r} onView={openView} onEdit={openEdit} onDelete={crud.remove} /> },
  ];

  const filterBar = (
    <>
      <Select className="w-full sm:w-52" aria-label="District" placeholder="सर्व जिल्हे" options={districts} value={filters.districtId} onChange={(v) => setFilters((f) => ({ ...f, districtId: v }))} />
      <NativeSelect className="w-full sm:w-36" aria-label="Financial year" placeholder="सर्व वर्षे" options={years} value={filters.financialYearId} onChange={(e) => setFilters((f) => ({ ...f, financialYearId: e.target.value }))} />
      <NativeSelect className="w-full sm:w-40" aria-label="Tax type" placeholder="सर्व प्रकार" options={TYPES} value={filters.taxType} onChange={(e) => setFilters((f) => ({ ...f, taxType: e.target.value }))} />
    </>
  );

  return (
    <>
      <PageHeader
        title="आरोग्य व दिवाबत्ती कर"
        subtitle="Health & light tax"
        description="जिल्हा व आर्थिक वर्षानुसार क्षेत्रफळ गटनिहाय किमान / कमाल दर"
        actions={can(MODULE, 'create') && <Button icon={Plus} onClick={openBulk}>दर जोडा / अद्ययावत करा</Button>}
      />

      <DataTable columns={columns} fetcher={lightWaterTaxesApi.list} params={filters} filters={filterBar} reloadKey={crud.reloadKey} excelName="आरोग्य व दिवाबत्ती कर" caption="Health & light tax" />

      <Drawer
        open={drawer === 'bulk'}
        onClose={() => setDrawer(null)}
        width="max-w-3xl"
        title="आरोग्य व दिवाबत्ती कर — दर"
        description="जिल्हा व वर्ष निवडल्यावर असलेले दर आपोआप भरले जातील."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrawer(null)}>रद्द करा</Button>
            <Button type="submit" form={FORM_ID} loading={saving}>साठवा (Save)</Button>
          </>
        }
      >
        <form id={FORM_ID} noValidate onSubmit={(e) => { e.preventDefault(); saveBulk(); }} className="flex flex-col gap-6">
          {headFields(false)}
          <FormField label="क्षेत्रफळ गटनिहाय दर (₹)" error={errors.grid} hint={loadingExisting ? 'असलेले दर लोड होत आहेत…' : 'एका गटासाठी किमान व कमाल दोन्ही भरा; रिकामे गट साठवले जाणार नाहीत'}>
            {slabs === null ? (
              <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:bg-slate-800/60 dark:text-slate-400">
                    <tr>
                      <th scope="col" rowSpan={2} className="px-3 py-2.5 text-left align-bottom">क्षेत्रफळ (sq.ft)</th>
                      {TYPES.map((t) => (
                        <th key={t.value} scope="colgroup" colSpan={2} className={cn('px-3 pt-2.5 pb-1 text-center', t.value === 'arogya' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400')}>
                          {t.label}
                        </th>
                      ))}
                    </tr>
                    <tr>
                      {TYPES.map((t) => (
                        <th key={t.value} scope="col" colSpan={2} className="px-2 pb-2">
                          <div className="grid grid-cols-2 gap-2 text-center"><span>किमान</span><span>कमाल</span></div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {slabs.map((s) => (
                      <tr key={`${s.fromSqft}-${s.toSqft}`}>
                        <td className="px-3 py-2 font-medium whitespace-nowrap text-slate-800 tabular-nums dark:text-slate-200">
                          {toMarathiDigits(s.fromSqft)} – {toMarathiDigits(s.toSqft)}
                        </td>
                        {TYPES.map((t) => (
                          <td key={t.value} colSpan={2} className="px-2 py-2">
                            <div className="grid grid-cols-2 gap-2">
                              {rateInput(cellKey(t.value, s, 'min'), `${t.label} ${s.fromSqft}-${s.toSqft} किमान`)}
                              {rateInput(cellKey(t.value, s, 'max'), `${t.label} ${s.fromSqft}-${s.toSqft} कमाल`)}
                            </div>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </FormField>
        </form>
      </Drawer>

      <Drawer
        open={drawer === 'edit' && Boolean(current)}
        onClose={() => setDrawer(null)}
        title="दर बदला"
        description={current ? `${typeLabel(current.taxType)} · ${current.fromSqft}–${current.toSqft} sq.ft` : ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrawer(null)}>रद्द करा</Button>
            <Button type="submit" form={`${FORM_ID}-edit`} loading={saving}>साठवा (Save)</Button>
          </>
        }
      >
        <form id={`${FORM_ID}-edit`} noValidate onSubmit={(e) => { e.preventDefault(); saveEdit(); }} className="flex flex-col gap-5">
          {headFields(true)}
          <div className="grid grid-cols-2 gap-5">
            <FormField label="किमान दर (Min)" required>{rateInput('min', 'किमान दर')}</FormField>
            <FormField label="कमाल दर (Max)" required>{rateInput('max', 'कमाल दर')}</FormField>
          </div>
        </form>
      </Drawer>

      <Drawer open={drawer === 'view' && Boolean(current)} onClose={() => setDrawer(null)} title={current ? typeLabel(current.taxType) : ''} description="आरोग्य व दिवाबत्ती कर माहिती">
        {current && (
          <DetailList
            items={[
              { label: 'जिल्हा', value: current.district ? `${current.district.nameMr || ''} · ${current.district.nameEn}` : '' },
              { label: 'आर्थिक वर्ष', value: current.financialYear?.label },
              { label: 'ठराव दिनांक', value: toMarathiDigits(date(current.resolutionDate)) },
              { label: 'ठराव क्रमांक', value: current.resolutionNo },
              { label: 'प्रकार', value: typeLabel(current.taxType) },
              { label: 'क्षेत्रफळ', value: `${toMarathiDigits(current.fromSqft)} – ${toMarathiDigits(current.toSqft)} sq.ft` },
              { label: 'किमान दर', value: money(current.minRate) },
              { label: 'कमाल दर', value: money(current.maxRate) },
            ]}
          />
        )}
      </Drawer>
    </>
  );
}
