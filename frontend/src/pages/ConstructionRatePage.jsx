import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { constructionRatesApi } from '../api/constructionRates';
import { financialYearsApi } from '../api/financialYears';
import { mastersApi } from '../api/masters';
import { geoApi } from '../api/geo';
import { useAuth } from '../context/AuthContext';
import PageHeader from '../components/layout/PageHeader';
import DataTable from '../components/DataTable';
import RowActions from '../components/RowActions';
import DetailList from '../components/DetailList';
import { Badge, Button, Drawer, EmptyState, FormField, Input, NativeSelect, Select, Skeleton } from '../components/ui';
import useCrud from '../utils/useCrud';
import { geoOption } from '../utils/useGeo';
import { notifySuccess, showApiError } from '../utils/notify';
import { RULES } from '../utils/validation';
import cn from '../components/ui/cn';

const MODULE = 'construction-rate';
const FORM_ID = 'rate-form';
const money = (n) => (n === null || n === undefined || n === '' ? <span className="text-slate-400">—</span> : <span className="tabular-nums">₹ {Number(n).toLocaleString('en-IN')}</span>);
const cleanDecimal = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');

const has = (x) => x !== undefined && x !== null && x !== '';

async function loadAllDistricts() {
  const list = await geoApi.districts(); // no filter = every district
  return list.sort((a, b) => a.nameEn.localeCompare(b.nameEn));
}

export default function ConstructionRatePage() {
  const { can } = useAuth();
  const [years, setYears] = useState([]);
  const [districts, setDistricts] = useState([]);
  const [milkatTypes, setMilkatTypes] = useState(null);
  const [drawer, setDrawer] = useState(null); // 'bulk' | 'edit' | 'view'
  const [yearId, setYearId] = useState('');
  const [districtId, setDistrictId] = useState('');
  const [rates, setRates] = useState({});
  const [errors, setErrors] = useState({});
  const [loadingExisting, setLoadingExisting] = useState(false);
  const [current, setCurrent] = useState(null);
  const [saving, setSaving] = useState(false);
  const [filters, setFilters] = useState({ financialYearId: '', districtId: '' });
  const crud = useCrud(constructionRatesApi, (r) => `${r.milkatType?.name} · ${r.district?.nameEn}`);

  useEffect(() => {
    financialYearsApi.options().then((y) => setYears(y.map((x) => ({ value: x.id, label: x.label + (x.isCurrent ? ' (चालू)' : '') })))).catch(() => {});
    loadAllDistricts().then((d) => setDistricts(d.map(geoOption))).catch(() => {});
    mastersApi.options('milkat-type').then(setMilkatTypes).catch(() => setMilkatTypes([]));
  }, []);

  useEffect(() => {
    if (drawer !== 'bulk' || !yearId || !districtId) return;
    setLoadingExisting(true);
    constructionRatesApi
      .list({ financialYearId: yearId, districtId, limit: 1000 })
      .then(({ data }) => {
        const map = {};
        data.forEach((r) => {
          map[r.milkatTypeId] = { rate: r.rate ?? '', minRate: r.minRate ?? '', maxRate: r.maxRate ?? '' };
        });
        setRates(map);
      })
      .catch(() => setRates({}))
      .finally(() => setLoadingExisting(false));
  }, [drawer, yearId, districtId]);

  const setRate = (mid, field, value) => {
    setRates((r) => ({ ...r, [mid]: { ...(r[mid] || {}), [field]: cleanDecimal(value) } }));
    setErrors((e) => ({ ...e, [`${mid}.${field}`]: undefined, rates: undefined }));
  };

  const validateRows = (ids) => {
    const errs = {};
    ids.forEach((mid) => {
      const r = rates[mid] || {};
      ['rate', 'minRate', 'maxRate'].forEach((f) => {
        if (!has(r[f])) errs[`${mid}.${f}`] = 'आवश्यक';
        else if (!RULES.decimal.test(String(r[f]))) errs[`${mid}.${f}`] = 'अवैध';
      });
      if (has(r.minRate) && has(r.maxRate) && Number(r.minRate) > Number(r.maxRate)) errs[`${mid}.maxRate`] = 'कमाल < किमान';
    });
    return errs;
  };

  const openBulk = () => {
    setYearId(years.find((y) => y.label.includes('चालू'))?.value || '');
    setDistrictId(filters.districtId || '');
    setRates({});
    setErrors({});
    setDrawer('bulk');
  };

  const saveBulk = async () => {
    const errs = {};
    if (!yearId) errs.yearId = 'आर्थिक वर्ष निवडा';
    if (!districtId) errs.districtId = 'जिल्हा निवडा';
    // a row counts once any of its three values is typed; then rate, min and max are all required
    const filled = (milkatTypes || []).filter((m) => ['rate', 'minRate', 'maxRate'].some((f) => has(rates[m.id]?.[f])));
    if (!filled.length) errs.rates = 'किमान एका मिळकत प्रकारासाठी दर, किमान व कमाल भरा';
    Object.assign(errs, validateRows(filled.map((m) => m.id)));
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      const res = await constructionRatesApi.bulk({
        financialYearId: Number(yearId),
        districtId: Number(districtId),
        rates: filled.map((m) => {
          const r = rates[m.id];
          return { milkatTypeId: m.id, rate: Number(r.rate), minRate: Number(r.minRate), maxRate: Number(r.maxRate) };
        }),
      });
      notifySuccess(`${res?.saved ?? filled.length} दर साठवले`);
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
      const d = await constructionRatesApi.get(row.id);
      setCurrent(d);
      setRates({ [d.milkatTypeId]: { rate: d.rate ?? '', minRate: d.minRate ?? '', maxRate: d.maxRate ?? '' } });
      setErrors({});
      setDrawer('edit');
    } catch (err) {
      showApiError(err);
    }
  };

  const openView = async (row) => {
    try {
      setCurrent(await constructionRatesApi.get(row.id));
      setDrawer('view');
    } catch (err) {
      showApiError(err);
    }
  };

  const saveEdit = async () => {
    const mid = current.milkatTypeId;
    const r = rates[mid] || {};
    const errs = validateRows([mid]);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      await constructionRatesApi.update(current.id, {
        rate: Number(r.rate),
        minRate: Number(r.minRate),
        maxRate: Number(r.maxRate),
      });
      notifySuccess('दर अद्ययावत केला');
      setDrawer(null);
      crud.reload();
    } catch (err) {
      showApiError(err);
    } finally {
      setSaving(false);
    }
  };

  const rateCell = (mid, field, label) => {
    const err = errors[`${mid}.${field}`];
    return (
      <div>
        <Input
          inputMode="decimal"
          aria-label={label}
          className={cn('h-9 text-right tabular-nums', field === 'rate' && 'font-medium')}
          placeholder="0.00"
          error={err}
          value={rates[mid]?.[field] ?? ''}
          onChange={(e) => setRate(mid, field, e.target.value)}
        />
        {err && <p className="mt-1 text-right text-[11px] text-rose-600">{err}</p>}
      </div>
    );
  };

  const rateGrid = (list) => (
    <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:bg-slate-800/60 dark:text-slate-400">
          <tr>
            <th scope="col" className="px-3 py-2.5 text-left">मिळकत प्रकार</th>
            <th scope="col" className="w-28 px-2 py-2.5 text-right">किमान<span className="text-rose-500">*</span></th>
            <th scope="col" className="w-28 px-2 py-2.5 text-right">कमाल<span className="text-rose-500">*</span></th>
            <th scope="col" className="w-32 px-3 py-2.5 text-right">
              बांधकाम दर<span className="text-rose-500">*</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
          {list.map((m) => (
            <tr key={m.id}>
              <td className="px-3 py-2 font-medium text-slate-800 dark:text-slate-200">{m.name}</td>
              <td className="px-2 py-2">{rateCell(m.id, 'minRate', `${m.name} किमान दर`)}</td>
              <td className="px-2 py-2">{rateCell(m.id, 'maxRate', `${m.name} कमाल दर`)}</td>
              <td className="px-3 py-2">{rateCell(m.id, 'rate', `${m.name} बांधकाम दर`)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const columns = [
    { header: 'अ.क्रं.', serial: true, sortKey: 'id', className: 'w-16' },
    { header: 'आर्थिक वर्ष', render: (r) => <Badge>{r.financialYear?.label}</Badge>, excel: (r) => r.financialYear?.label },
    { header: 'जिल्हा', render: (r) => r.district?.nameMr || r.district?.nameEn, excel: (r) => r.district?.nameEn },
    { header: 'मिळकत प्रकार', render: (r) => <span className="font-medium text-slate-900 dark:text-white">{r.milkatType?.name}</span>, excel: (r) => r.milkatType?.name },
    { header: 'किमान दर', key: 'minRate', sortKey: 'minRate', align: 'right', render: (r) => money(r.minRate) },
    { header: 'कमाल दर', key: 'maxRate', sortKey: 'maxRate', align: 'right', render: (r) => money(r.maxRate) },
    { header: 'बांधकाम दर', key: 'rate', sortKey: 'rate', align: 'right', render: (r) => <span className="font-semibold text-slate-900 dark:text-white">{money(r.rate)}</span> },
    {
      header: 'कृती',
      export: false,
      align: 'right',
      render: (r) => <RowActions module={MODULE} row={r} onView={openView} onEdit={openEdit} onDelete={crud.remove} />,
    },
  ];

  const filterBar = (
    <>
      <NativeSelect className="w-full sm:w-40" aria-label="Financial year" placeholder="सर्व वर्षे" options={years} value={filters.financialYearId} onChange={(e) => setFilters((f) => ({ ...f, financialYearId: e.target.value }))} />
      <Select className="w-full sm:w-56" aria-label="District" placeholder="सर्व जिल्हे" options={districts} value={filters.districtId} onChange={(val) => setFilters((f) => ({ ...f, districtId: val }))} />
    </>
  );

  return (
    <>
      <PageHeader
        title="बांधकाम दर"
        subtitle="Construction rates"
        description="आर्थिक वर्ष व जिल्ह्यानुसार प्रत्येक मिळकत प्रकारासाठी दर (₹ प्रति चौ. मी.)"
        actions={can(MODULE, 'create') && <Button icon={Plus} onClick={openBulk}>दर जोडा / अद्ययावत करा</Button>}
      />

      <DataTable columns={columns} fetcher={constructionRatesApi.list} params={filters} filters={filterBar} reloadKey={crud.reloadKey} excelName="बांधकाम दर" caption="Construction rates" />

      <Drawer
        open={drawer === 'bulk'}
        onClose={() => setDrawer(null)}
        width="max-w-2xl"
        title="बांधकाम दर जोडा"
        description="आर्थिक वर्ष व जिल्हा निवडा — असलेले दर आपोआप भरले जातील."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrawer(null)}>रद्द करा</Button>
            <Button type="submit" form={FORM_ID} loading={saving}>साठवा (Save)</Button>
          </>
        }
      >
        <form id={FORM_ID} noValidate onSubmit={(e) => { e.preventDefault(); saveBulk(); }} className="flex flex-col gap-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <FormField id="yearId" label="आर्थिक वर्ष" required error={errors.yearId}>
              <NativeSelect id="yearId" placeholder="निवडा" options={years} value={yearId} error={errors.yearId} onChange={(e) => { setYearId(e.target.value); setErrors((x) => ({ ...x, yearId: undefined })); }} />
            </FormField>
            <FormField id="districtId" label="जिल्हा" required error={errors.districtId}>
              <Select id="districtId" options={districts} value={districtId} error={errors.districtId} onChange={(val) => { setDistrictId(val); setErrors((x) => ({ ...x, districtId: undefined })); }} />
            </FormField>
          </div>
          <FormField label="मिळकत प्रकारनिहाय दर" error={errors.rates} hint={loadingExisting ? 'असलेले दर लोड होत आहेत…' : 'भरलेल्या ओळीत दर, किमान व कमाल तिन्ही आवश्यक; रिकाम्या ओळी साठवल्या जाणार नाहीत'}>
            {milkatTypes === null ? (
              <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
            ) : milkatTypes.length ? (
              rateGrid(milkatTypes)
            ) : (
              <EmptyState className="rounded-xl border border-dashed border-slate-200 py-8 dark:border-slate-700" title="मिळकत प्रकार नाहीत" description="आधी 'मिळकत प्रकार' मास्टरमध्ये नोंदी जोडा." />
            )}
          </FormField>
        </form>
      </Drawer>

      <Drawer
        open={drawer === 'edit' && Boolean(current)}
        onClose={() => setDrawer(null)}
        title="बांधकाम दर बदला"
        description={current ? `${current.financialYear?.label} · ${current.district?.nameMr || current.district?.nameEn}` : ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrawer(null)}>रद्द करा</Button>
            <Button type="submit" form={`${FORM_ID}-edit`} loading={saving}>साठवा (Save)</Button>
          </>
        }
      >
        {current && (
          <form id={`${FORM_ID}-edit`} noValidate onSubmit={(e) => { e.preventDefault(); saveEdit(); }}>
            {rateGrid([{ id: current.milkatTypeId, name: current.milkatType?.name }])}
          </form>
        )}
      </Drawer>

      <Drawer open={drawer === 'view' && Boolean(current)} onClose={() => setDrawer(null)} title={current?.milkatType?.name} description="बांधकाम दर माहिती">
        {current && (
          <DetailList
            items={[
              { label: 'आर्थिक वर्ष', value: current.financialYear?.label },
              { label: 'जिल्हा', value: current.district ? `${current.district.nameMr} · ${current.district.nameEn}` : '' },
              { label: 'मिळकत प्रकार', value: current.milkatType?.name },
              { label: 'बांधकाम दर', value: money(current.rate) },
              { label: 'किमान दर', value: money(current.minRate) },
              { label: 'कमाल दर', value: money(current.maxRate) },
            ]}
          />
        )}
      </Drawer>
    </>
  );
}

