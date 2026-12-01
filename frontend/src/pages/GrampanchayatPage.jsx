import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { grampanchayatsApi } from '../api/grampanchayats';
import { geoApi } from '../api/geo';
import { useAuth } from '../context/AuthContext';
import PageHeader from '../components/layout/PageHeader';
import DataTable from '../components/DataTable';
import RowActions from '../components/RowActions';
import DetailList from '../components/DetailList';
import { FormSection } from '../components/users/FormSection';
import { Badge, Button, Drawer, FormField, Input, Select, StatusBadge } from '../components/ui';
import useForm from '../utils/useForm';
import useCrud from '../utils/useCrud';
import useGeo from '../utils/useGeo';
import { notifySuccess, showApiError } from '../utils/notify';
import { toMarathiDigits } from '../utils/marathi';

const MODULE = 'grampanchayat';
const FORM_ID = 'gp-form';
const EMPTY = {
  id: 0, nameEn: '', nameMr: '', lgdCode: '', divisionId: '',
  districtNameEn: '', districtNameMr: '', districtLgdCode: '', blockNameEn: '', blockNameMr: '', blockLgdCode: '',
};
const both = (o) => (o ? (o.nameMr ? `${o.nameMr} · ${o.nameEn}` : o.nameEn) : '');
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

function TwoLine({ mr, en }) {
  return (
    <div className="min-w-0">
      <p className="truncate font-medium text-slate-900 dark:text-white">{mr || en}</p>
      {mr && en && <p className="truncate text-xs text-slate-500 dark:text-slate-400">{en}</p>}
    </div>
  );
}

export default function GrampanchayatPage() {
  const { can } = useAuth();
  const [filters, setFilters] = useState({ divisionId: '', districtId: '', blockId: '' });
  const [drawer, setDrawer] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [districtList, setDistrictList] = useState([]);
  const [blockList, setBlockList] = useState([]);
  const crud = useCrud(grampanchayatsApi, (r) => r.nameMr || r.nameEn);
  const form = useForm(EMPTY, {
    nameEn: { required: true, rule: 'marathiAlphaNumberic' },
    nameMr: { required: true, rule: 'marathiAlphaNumberic' },
    lgdCode: { required: true, rule: 'number', message: '*फक्त अंक' },
    divisionId: { required: true },
    districtNameEn: { required: true, rule: 'marathiAlphaNumberic' },
    districtNameMr: { rule: 'marathiAlphaNumberic' },
    districtLgdCode: { required: true, rule: 'number', message: '*फक्त अंक' },
    blockNameEn: { required: true, rule: 'marathiAlphaNumberic' },
    blockNameMr: { rule: 'marathiAlphaNumberic' },
    blockLgdCode: { required: true, rule: 'number', message: '*फक्त अंक' },
  });
  const v = form.values;
  const fGeo = useGeo(filters.divisionId, filters.districtId);
  const formGeo = useGeo('', '');

  // suggestions: districts of the chosen division, blocks of the matched district
  useEffect(() => {
    if (drawer !== 'form' || !v.divisionId) {
      setDistrictList([]);
      return;
    }
    geoApi.districts(v.divisionId).then(setDistrictList).catch(() => setDistrictList([]));
  }, [drawer, v.divisionId]);

  const matchedDistrict = useMemo(
    () => districtList.find((d) => (v.districtLgdCode && String(d.lgdCode) === String(v.districtLgdCode)) || same(d.nameEn, v.districtNameEn)),
    [districtList, v.districtLgdCode, v.districtNameEn]
  );

  useEffect(() => {
    if (!matchedDistrict) {
      setBlockList([]);
      return;
    }
    geoApi.blocks(matchedDistrict.id).then(setBlockList).catch(() => setBlockList([]));
  }, [matchedDistrict]);

  // Fill blanks from a recognised district/block even when the suggestion list loads after typing.
  const matchedBlock = useMemo(() => blockList.find((b) => same(b.nameEn, v.blockNameEn)), [blockList, v.blockNameEn]);
  useEffect(() => {
    if (!matchedDistrict) return;
    if (!v.districtNameMr && matchedDistrict.nameMr) form.setField('districtNameMr', matchedDistrict.nameMr);
    if (!v.districtLgdCode && matchedDistrict.lgdCode) form.setField('districtLgdCode', String(matchedDistrict.lgdCode));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchedDistrict]);
  useEffect(() => {
    if (!matchedBlock) return;
    if (!v.blockNameMr && matchedBlock.nameMr) form.setField('blockNameMr', matchedBlock.nameMr);
    if (!v.blockLgdCode && matchedBlock.lgdCode) form.setField('blockLgdCode', String(matchedBlock.lgdCode));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchedBlock]);

  const setFilter = (name) => (value) =>
    setFilters((f) => (name === 'divisionId' ? { divisionId: value, districtId: '', blockId: '' } : name === 'districtId' ? { ...f, districtId: value, blockId: '' } : { ...f, [name]: value }));

  const onDistrictName = (e) => {
    const val = e.target.value;
    form.setField('districtNameEn', val);
    const hit = districtList.find((d) => same(d.nameEn, val));
    if (hit) {
      form.setField('districtNameMr', hit.nameMr || '');
      form.setField('districtLgdCode', hit.lgdCode ? String(hit.lgdCode) : '');
    }
  };
  const onBlockName = (e) => {
    const val = e.target.value;
    form.setField('blockNameEn', val);
    const hit = blockList.find((b) => same(b.nameEn, val));
    if (hit) {
      form.setField('blockNameMr', hit.nameMr || '');
      form.setField('blockLgdCode', hit.lgdCode ? String(hit.lgdCode) : '');
    }
  };

  const openAdd = () => {
    form.reset({ ...EMPTY, divisionId: filters.divisionId || '' });
    setDrawer('form');
  };

  const openEdit = async (row) => {
    try {
      const d = await grampanchayatsApi.get(row.id);
      const s = (x) => (x === null || x === undefined ? '' : String(x));
      form.reset({
        id: d.id,
        nameEn: s(d.nameEn),
        nameMr: s(d.nameMr),
        lgdCode: s(d.lgdCode),
        divisionId: s(d.division?.id),
        districtNameEn: s(d.district?.nameEn),
        districtNameMr: s(d.district?.nameMr),
        districtLgdCode: s(d.district?.lgdCode),
        blockNameEn: s(d.block?.nameEn),
        blockNameMr: s(d.block?.nameMr),
        blockLgdCode: s(d.block?.lgdCode),
      });
      setDrawer('form');
    } catch (err) {
      showApiError(err);
    }
  };

  const openView = async (row) => {
    try {
      setViewing(await grampanchayatsApi.get(row.id));
      setDrawer('view');
    } catch (err) {
      showApiError(err);
    }
  };

  const save = async () => {
    if (!form.validate()) return;
    const t = (x) => String(x || '').trim();
    const body = {
      nameEn: t(v.nameEn),
      nameMr: t(v.nameMr),
      lgdCode: t(v.lgdCode),
      divisionId: Number(v.divisionId),
      districtNameEn: t(v.districtNameEn),
      districtNameMr: t(v.districtNameMr) || null,
      districtLgdCode: t(v.districtLgdCode),
      blockNameEn: t(v.blockNameEn),
      blockNameMr: t(v.blockNameMr) || null,
      blockLgdCode: t(v.blockLgdCode),
    };
    const ok = await form.submit(() => (v.id ? grampanchayatsApi.update(v.id, body) : grampanchayatsApi.create(body)));
    if (ok) {
      notifySuccess(v.id ? 'ग्रामपंचायत अद्ययावत केली' : 'ग्रामपंचायत जोडली');
      setDrawer(null);
      crud.reload();
    }
  };

  const columns = [
    { header: 'अ.क्रं.', serial: true, sortKey: 'id', className: 'w-16' },
    { header: 'GP LGD Code', key: 'lgdCode', sortKey: 'lgdCode', render: (r) => <span className="font-mono text-xs tabular-nums">{r.lgdCode}</span> },
    { header: 'ग्रामपंचायत', key: 'nameMr', sortKey: 'nameMr', render: (r) => <TwoLine mr={r.nameMr} en={r.nameEn} />, excel: (r) => `${r.nameMr} / ${r.nameEn}` },
    { header: 'तालुका (Block)', render: (r) => <TwoLine mr={r.block?.nameMr} en={r.block?.nameEn} />, excel: (r) => both(r.block) },
    { header: 'जिल्हा (District)', render: (r) => <TwoLine mr={r.district?.nameMr} en={r.district?.nameEn} />, excel: (r) => both(r.district) },
    { header: 'विभाग (Division)', render: (r) => <TwoLine mr={r.division?.nameMr} en={r.division?.nameEn} />, excel: (r) => both(r.division) },
    { header: 'Users', key: 'userCount', align: 'center', render: (r) => <Badge tone={r.userCount ? 'brand' : 'neutral'}>{toMarathiDigits(r.userCount ?? 0)}</Badge>, excel: (r) => r.userCount ?? 0 },
    { header: 'स्थिती', key: 'isActive', render: (r) => <StatusBadge active={r.isActive} />, excel: (r) => (r.isActive ? 'Active' : 'Inactive') },
    {
      header: 'कृती',
      export: false,
      align: 'right',
      render: (r) => (
        <RowActions module={MODULE} row={r} onView={openView} onEdit={openEdit} onToggle={crud.toggle} onDelete={crud.remove} usersLink={can('users', 'list') ? `/masters/grampanchayat/${r.id}/users` : null} />
      ),
    },
  ];

  const filterBar = (
    <>
      <Select className="w-full sm:w-48" aria-label="Division filter" placeholder="सर्व विभाग" options={fGeo.divisions} value={filters.divisionId} onChange={setFilter('divisionId')} isLoading={fGeo.loading.divisions} />
      <Select className="w-full sm:w-48" aria-label="District filter" placeholder="सर्व जिल्हे" options={fGeo.districts} value={filters.districtId} onChange={setFilter('districtId')} isDisabled={!filters.divisionId} isLoading={fGeo.loading.districts} />
      <Select className="w-full sm:w-48" aria-label="Block filter" placeholder="सर्व तालुके" options={fGeo.blocks} value={filters.blockId} onChange={setFilter('blockId')} isDisabled={!filters.districtId} isLoading={fGeo.loading.blocks} />
    </>
  );

  const fld = (name, label, opts = {}) => (
    <FormField id={name} label={label} required={opts.required} error={form.errors[name]} hint={opts.hint} className={opts.className}>
      <Input id={name} value={v[name]} error={form.errors[name]} onChange={opts.onChange || ((e) => form.setField(name, opts.digits ? e.target.value.replace(/\D/g, '') : e.target.value))} {...opts.input} />
    </FormField>
  );

  return (
    <>
      <PageHeader
        title="ग्रामपंचायत"
        subtitle="Grampanchayats"
        description="LGD कोडसह सर्व ग्रामपंचायतींची यादी"
        actions={can(MODULE, 'create') && <Button icon={Plus} onClick={openAdd}>ग्रामपंचायत माहिती जोडा</Button>}
      />

      <DataTable columns={columns} fetcher={grampanchayatsApi.list} params={filters} filters={filterBar} reloadKey={crud.reloadKey} excelName="ग्रामपंचायत" caption="Grampanchayats" searchPlaceholder="नाव किंवा LGD code शोधा…" />

      <Drawer
        open={drawer === 'form'}
        onClose={() => setDrawer(null)}
        width="max-w-2xl"
        title={v.id ? 'ग्रामपंचायत माहिती बदला' : 'ग्रामपंचायत माहिती जोडा'}
        description="जिल्हा / तालुका यादीतून निवडा किंवा नवीन नाव व LGD कोड टाइप करा — नसल्यास आपोआप तयार होईल."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrawer(null)}>रद्द करा</Button>
            <Button type="submit" form={FORM_ID} loading={form.saving}>साठवा (Save)</Button>
          </>
        }
      >
        <form id={FORM_ID} noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="flex flex-col gap-8">
          <FormSection title="ग्रामपंचायत (Grampanchayat)">
            <div className="grid gap-5 sm:grid-cols-2">
              {fld('nameMr', 'ग्रामपंचायतचे नाव (मराठी)', { required: true, input: { 'data-autofocus': true, placeholder: 'उदा. कोरेगाव मूळ' } })}
              {fld('nameEn', 'Grampanchayat name (English)', { required: true, input: { placeholder: 'e.g. Koregaon Mul' } })}
              {fld('lgdCode', 'GP LGD Code', { required: true, digits: true, input: { inputMode: 'numeric', className: 'font-mono', placeholder: '194907' } })}
            </div>
          </FormSection>

          <FormSection title="स्थान (Location)" description="विभाग निवडा; जिल्हा व तालुका नावे सुचवली जातात">
            <div className="grid gap-5 sm:grid-cols-2">
              <FormField id="divisionId" label="विभाग (Division)" required error={form.errors.divisionId} className="sm:col-span-2">
                <Select id="divisionId" options={formGeo.divisions} value={v.divisionId} onChange={(val) => form.setField('divisionId', val)} error={form.errors.divisionId} isLoading={formGeo.loading.divisions} />
              </FormField>
              {fld('districtNameEn', 'District Name (English)', { required: true, onChange: onDistrictName, hint: matchedDistrict ? 'असलेला जिल्हा' : v.districtNameEn ? 'नवीन जिल्हा तयार होईल' : undefined, input: { list: 'dl-districts', autoComplete: 'off', placeholder: 'e.g. Pune' } })}
              {fld('districtNameMr', 'जिल्ह्याचे नाव (मराठी)', { input: { placeholder: 'उदा. पुणे' } })}
              {fld('districtLgdCode', 'District LGD Code', { required: true, digits: true, input: { inputMode: 'numeric', className: 'font-mono' } })}
              <div className="hidden sm:block" />
              {fld('blockNameEn', 'Block Name (English)', { required: true, onChange: onBlockName, hint: blockList.some((b) => same(b.nameEn, v.blockNameEn)) ? 'असलेला तालुका' : v.blockNameEn ? 'नवीन तालुका तयार होईल' : undefined, input: { list: 'dl-blocks', autoComplete: 'off', placeholder: 'e.g. Haveli' } })}
              {fld('blockNameMr', 'तालुक्याचे नाव (मराठी)', { input: { placeholder: 'उदा. हवेली' } })}
              {fld('blockLgdCode', 'Block LGD Code', { required: true, digits: true, input: { inputMode: 'numeric', className: 'font-mono' } })}
            </div>
            <datalist id="dl-districts">
              {districtList.map((d) => (
                <option key={d.id} value={d.nameEn}>{[d.nameMr, d.lgdCode && `LGD ${d.lgdCode}`].filter(Boolean).join(' · ')}</option>
              ))}
            </datalist>
            <datalist id="dl-blocks">
              {blockList.map((b) => (
                <option key={b.id} value={b.nameEn}>{[b.nameMr, b.lgdCode && `LGD ${b.lgdCode}`].filter(Boolean).join(' · ')}</option>
              ))}
            </datalist>
          </FormSection>
        </form>
      </Drawer>

      <Drawer open={drawer === 'view' && Boolean(viewing)} onClose={() => setDrawer(null)} title={viewing?.nameMr || viewing?.nameEn} description={viewing ? `GP LGD ${viewing.lgdCode}` : ''}>
        {viewing && (
          <DetailList
            items={[
              { label: 'ग्रामपंचायत LGD Code', value: <span className="font-mono">{viewing.lgdCode}</span> },
              { label: 'स्थिती', value: <StatusBadge active={viewing.isActive} /> },
              { label: 'ग्रामपंचायतचे नाव (मराठी)', value: viewing.nameMr },
              { label: 'Grampanchayat name', value: viewing.nameEn },
              { label: 'Block LGD Code', value: viewing.block?.lgdCode },
              { label: 'Block Name', value: both(viewing.block) },
              { label: 'District LGD Code', value: viewing.district?.lgdCode },
              { label: 'District Name', value: both(viewing.district) },
              { label: 'Division Name', value: both(viewing.division) },
              { label: 'Users', value: toMarathiDigits(viewing.userCount ?? 0) },
            ]}
          />
        )}
      </Drawer>
    </>
  );
}
