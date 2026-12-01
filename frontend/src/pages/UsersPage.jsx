import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building, CreditCard, IdCard, KeyRound, MapPinned, Plus, Upload, UserRound, X } from 'lucide-react';
import { usersApi } from '../api/users';
import { rolesApi } from '../api/roles';
import { useAuth } from '../context/AuthContext';
import PageHeader from '../components/layout/PageHeader';
import DataTable from '../components/DataTable';
import RowActions from '../components/RowActions';
import GpRow from '../components/users/GpRow';
import UserDetail from '../components/users/UserDetail';
import ImportUsersModal from '../components/users/ImportUsersModal';
import { DerivedInput, FormSection } from '../components/users/FormSection';
import { Badge, Button, Drawer, FormField, Input, NativeSelect, Select, StatusBadge, Tabs, Textarea } from '../components/ui';
import useForm from '../utils/useForm';
import useCrud from '../utils/useCrud';
import { MSG } from '../utils/validation';
import { notifySuccess, showApiError } from '../utils/notify';
import { toMarathiDigits } from '../utils/marathi';
import { BLOOD_GROUPS, CSC_STATUS, GENDERS, MARITAL, OPERATOR_FIELDS, computeDerived, gpLabel, initials, isElectedSlug, nz, userToInput } from '../utils/userFields';

const MODULE = 'users';
const FORM_ID = 'user-form';
let rowSeq = 0;
const newRow = (gpIds = []) => ({ key: ++rowSeq, divisionId: '', districtId: '', blockId: '', gpIds });

const EMPTY = {
  id: 0, roleId: '', gpStatus: 'single', fullName: '', mothersName: '', gender: '', maritalStatus: '', dob: '', bloodGroup: '',
  permanentAddress: '', currentAddress: '', mobile: '', whatsapp: '', pan: '', aadhaar: '',
  lgdId: '', percentage: '', uniqueNo: '', cscId: '', cscCreatedOn: '', cscActive: '', csc2Id: '', len1: '', len2: '',
  bankName: '', bankBranch: '', bankAccountNo: '', ifsc: '', email: '', password: '',
};

export default function UsersPage() {
  const { can } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [assignable, setAssignable] = useState([]); // [{ id, slug, name, nameMr }]
  const [allRoles, setAllRoles] = useState([]);
  const [roleFilter, setRoleFilter] = useState('');
  const [status, setStatus] = useState('all');
  const [drawer, setDrawer] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [original, setOriginal] = useState(null); // full User being edited
  const [rows, setRows] = useState([newRow()]);
  const [rowsError, setRowsError] = useState('');
  const [known, setKnown] = useState({});
  const [importOpen, setImportOpen] = useState(false);
  const whatsappTouched = useRef(false);
  const crud = useCrud(usersApi, (r) => r.fullName);
  const grampanchayatFilter = searchParams.get('grampanchayatId') || '';

  const form = useForm(EMPTY, {});
  const v = form.values;
  const roleSlug = assignable.find((r) => String(r.id) === String(v.roleId))?.slug;
  const elected = isElectedSlug(roleSlug);
  const cluster = !elected && v.gpStatus === 'cluster';
  const derived = computeDerived(v);

  useEffect(() => {
    rolesApi.options({ assignable: true }).then(setAssignable).catch(() => setAssignable([]));
    rolesApi.options().then(setAllRoles).catch(() => setAllRoles([]));
  }, []);

  // surface API errors on grampanchayatIds under the GP rows
  useEffect(() => {
    if (form.errors.grampanchayatIds) setRowsError(String(form.errors.grampanchayatIds).replace(/^\*/, ''));
  }, [form.errors.grampanchayatIds]);

  // elected roles: force Single + one GP row with at most one GP
  useEffect(() => {
    if (!elected) return;
    if (v.gpStatus !== 'single') form.setField('gpStatus', 'single');
    setRows((rs) => (rs.length > 1 || rs[0]?.gpIds.length > 1 ? [{ ...rs[0], gpIds: rs[0].gpIds.slice(0, 1) }] : rs));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elected]);

  const roleOpts = useMemo(() => assignable.map((r) => ({ value: r.id, label: r.nameMr ? `${r.nameMr} (${r.name})` : r.name })), [assignable]);
  const roleFilterOpts = useMemo(() => allRoles.map((r) => ({ value: r.id, label: r.nameMr || r.name })), [allRoles]);
  const onKnown = useCallback((map) => setKnown((k) => ({ ...k, ...map })), []);

  const set = (name) => (eOrValue) => {
    let value = eOrValue?.target ? eOrValue.target.value : eOrValue;
    if (['pan', 'ifsc'].includes(name)) value = value.toUpperCase().replace(/\s/g, '');
    if (['mobile', 'whatsapp', 'aadhaar', 'cscId', 'bankAccountNo'].includes(name)) value = value.replace(/\D/g, '');
    if (name === 'percentage') value = value.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
    form.setField(name, value);
    if (name === 'whatsapp') whatsappTouched.current = true;
    if (name === 'mobile' && !whatsappTouched.current) form.setField('whatsapp', value);
  };

  const setGpStatus = (s) => {
    form.setField('gpStatus', s);
    if (s === 'single') setRows((rs) => [{ ...rs[0], gpIds: rs[0].gpIds.slice(0, 1) }]);
  };

  const checkAvailability = async (fields = ['email', 'mobile']) => {
    const params = { excludeId: v.id || undefined };
    if (fields.includes('email') && v.email.trim()) params.email = v.email.trim().toLowerCase();
    if (fields.includes('mobile') && /^[6-9]\d{9}$/.test(v.mobile)) params.mobile = v.mobile;
    if (!params.email && !params.mobile) return true;
    try {
      const r = await usersApi.checkAvailability(params);
      const errs = {};
      if (params.email && r.emailTaken) errs.email = MSG.emailTaken;
      if (params.mobile && r.mobileTaken) errs.mobile = MSG.mobileTaken;
      if (Object.keys(errs).length) form.setErrors((e) => ({ ...e, ...errs }));
      return !Object.keys(errs).length;
    } catch {
      return true; // server re-checks on save
    }
  };

  const openAdd = () => {
    whatsappTouched.current = false;
    form.reset(EMPTY);
    setOriginal(null);
    setRows([newRow()]);
    setRowsError('');
    setDrawer('form');
  };

  const openEdit = async (row) => {
    try {
      const u = await usersApi.get(row.id);
      const input = userToInput(u);
      whatsappTouched.current = Boolean(u.whatsapp && u.whatsapp !== u.mobile);
      setKnown((k) => ({ ...k, ...Object.fromEntries((u.grampanchayats || []).map((g) => [g.id, gpLabel(g)])) }));
      setOriginal(u);
      setRows(input.gpStatus === 'cluster' ? input.grampanchayatIds.map((id) => newRow([id])) : [newRow(input.grampanchayatIds.slice(0, 1))]);
      if (!input.grampanchayatIds.length) setRows([newRow()]);
      setRowsError('');
      const str = (x) => (x === null || x === undefined ? '' : String(x));
      form.reset({
        ...EMPTY,
        ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, str(input[k])])),
        id: u.id,
        roleId: str(input.roleId),
        gpStatus: input.gpStatus,
        cscActive: input.cscActive === null || input.cscActive === undefined ? '' : String(input.cscActive),
        password: '',
      });
      setDrawer('form');
    } catch (err) {
      showApiError(err);
    }
  };

  const openView = async (row) => {
    try {
      setViewing(await usersApi.get(row.id));
      setDrawer('view');
    } catch (err) {
      showApiError(err);
    }
  };

  const save = async () => {
    const pw = { rule: 'password', message: '*किमान ८ अक्षरे, अक्षर व अंक आवश्यक' };
    const ok = form.validate({
      roleId: { required: true },
      gpStatus: { required: true },
      fullName: { required: true, rule: 'marathiname' },
      mothersName: { rule: 'marathiname' },
      gender: { required: true },
      dob: { rule: 'date' },
      mobile: { required: true, rule: 'mobileNumber', message: MSG.mobile },
      whatsapp: { rule: 'mobileNumber', message: MSG.mobile },
      pan: { rule: 'pan', message: '*उदा. ABCDE1234F' },
      aadhaar: { rule: 'aadhaar', message: '*१२ अंकी आधार क्रमांक भरा' },
      email: { required: true, rule: 'email', message: '*योग्य ई-मेल भरा' },
      password: v.id ? pw : { ...pw, required: true },
      ...(elected
        ? {}
        : {
            cscId: { required: true, rule: 'cscid', message: '*१२ अंकी CSC ID भरा' },
            percentage: { rule: 'decimal' },
            ifsc: { rule: 'ifsc', message: '*उदा. SBIN0001234' },
            bankAccountNo: { rule: 'number' },
            csc2Id: { rule: 'numberCharacter' },
          }),
    });
    const gpIds = [...new Set(rows.flatMap((r) => r.gpIds).map(Number))];
    let gpErr = '';
    if (!gpIds.length) gpErr = 'किमान एक ग्रामपंचायत निवडा';
    else if (!cluster && gpIds.length > 1) gpErr = 'Single मध्ये फक्त एक ग्रामपंचायत निवडता येते';
    setRowsError(gpErr);
    if (!ok || gpErr) return;
    if (!(await checkAvailability())) return;

    const base = original ? userToInput(original) : {};
    const body = {
      ...base,
      roleId: Number(v.roleId),
      gpStatus: cluster ? 'cluster' : 'single',
      grampanchayatIds: gpIds,
      email: v.email.trim().toLowerCase(),
      mobile: v.mobile,
      fullName: v.fullName.trim(),
      mothersName: nz(v.mothersName),
      gender: v.gender,
      maritalStatus: nz(v.maritalStatus),
      dob: nz(v.dob),
      bloodGroup: nz(v.bloodGroup),
      permanentAddress: nz(v.permanentAddress),
      currentAddress: nz(v.currentAddress),
      whatsapp: nz(v.whatsapp),
      pan: nz(v.pan),
      aadhaar: nz(v.aadhaar),
    };
    OPERATOR_FIELDS.forEach((f) => {
      if (elected) delete body[f];
      else body[f] = f === 'cscActive' ? (v.cscActive === '' ? null : v.cscActive === 'true') : f === 'percentage' ? (v.percentage === '' ? null : Number(v.percentage)) : nz(v[f]);
    });
    if (v.password) body.password = v.password;

    const done = await form.submit(() => (v.id ? usersApi.update(v.id, body) : usersApi.create(body)));
    if (done) {
      notifySuccess(v.id ? 'वापरकर्ता अद्ययावत केला' : 'नवीन वापरकर्ता जोडला');
      setDrawer(null);
      crud.reload();
    }
  };

  const columns = [
    { header: 'अ.क्रं. (Sr. No.)', serial: true, sortKey: 'id', className: 'w-20' },
    {
      header: 'वापरकर्ता (User)',
      key: 'fullName',
      sortKey: 'fullName',
      render: (r) => (
        <div className="flex min-w-0 items-center gap-3">
          {r.profilePicUrl ? (
            <img src={r.profilePicUrl} alt="" className="size-9 shrink-0 rounded-full object-cover" />
          ) : (
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{initials(r.fullName)}</span>
          )}
          <div className="min-w-0">
            <p className="truncate font-medium text-slate-900 dark:text-white">{r.fullName}</p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">{r.email}</p>
          </div>
        </div>
      ),
      excel: (r) => r.fullName,
    },
    {
      header: 'भूमिका (Role)',
      render: (r) => (r.role ? <Badge tone="brand">{r.role.nameMr || r.role.name}</Badge> : <span className="text-xs font-medium text-rose-600">Not Assigned</span>),
      excel: (r) => r.role?.nameMr || r.role?.name || 'Not Assigned',
    },
    {
      header: 'ग्रामपंचायती (Assigned GPs)',
      render: (r) =>
        r.grampanchayats?.length ? (
          <ul className="max-w-xs space-y-0.5 text-[13px]">
            {r.grampanchayats.slice(0, 3).map((g) => (
              <li key={g.id} className="truncate" title={gpLabel(g)}>• {gpLabel(g)}</li>
            ))}
            {r.grampanchayats.length > 3 && <li className="text-xs font-medium text-brand-600">+{toMarathiDigits(r.grampanchayats.length - 3)} more</li>}
          </ul>
        ) : (
          <span className="text-xs font-medium text-rose-600 dark:text-rose-400">Not Assigned</span>
        ),
      excel: (r) => (r.grampanchayats?.length ? r.grampanchayats.map(gpLabel).join('; ') : 'Not Assigned'),
    },
    { header: 'संपर्क क्रमांक (Contact)', key: 'mobile', render: (r) => <span className="tabular-nums">{toMarathiDigits(r.mobile)}</span> },
    { header: 'स्थिती', key: 'isActive', render: (r) => <StatusBadge active={r.isActive} />, excel: (r) => (r.isActive ? 'Active' : 'Inactive') },
    {
      header: 'कृती (Action)',
      export: false,
      align: 'right',
      render: (r) => <RowActions module={MODULE} row={r} onView={openView} onEdit={openEdit} onToggle={crud.toggle} onDelete={crud.remove} />,
    },
  ];

  const filterBar = (
    <>
      <Select className="w-full sm:w-52" aria-label="Role filter" placeholder="सर्व भूमिका (All roles)" options={roleFilterOpts} value={roleFilter} onChange={setRoleFilter} />
      <Tabs value={status} onChange={setStatus} tabs={[{ key: 'all', label: 'सर्व' }, { key: 'active', label: 'सक्रिय' }, { key: 'inactive', label: 'निष्क्रिय' }]} />
      {grampanchayatFilter && (
        <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-1 pr-1 pl-3 text-xs font-medium text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">
          GP #{grampanchayatFilter}
          <button type="button" aria-label="GP filter काढा" onClick={() => setSearchParams({})} className="rounded-full p-0.5 hover:bg-brand-100 dark:hover:bg-brand-500/20">
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </span>
      )}
    </>
  );

  const field = (name, label, opts = {}) => (
    <FormField id={name} label={label} required={opts.required} error={form.errors[name]} hint={opts.hint} className={opts.className}>
      <Input id={name} value={v[name]} error={form.errors[name]} onChange={set(name)} onBlur={opts.onBlur} {...opts.input} />
    </FormField>
  );
  const derivedField = (id, label, value) => (
    <FormField id={id} label={label} hint="ऑटो">
      <DerivedInput id={id} value={value} />
    </FormField>
  );

  return (
    <>
      <PageHeader
        title="ग्रामपंचायत Users"
        subtitle="Users"
        description="वापरकर्ते, भूमिका आणि ग्रामपंचायत नियुक्ती"
        actions={
          can(MODULE, 'create') && (
            <>
              <Button variant="secondary" icon={Upload} onClick={() => setImportOpen(true)}>युजर्स आयात करा (Import CSV)</Button>
              <Button icon={Plus} onClick={openAdd}>नवीन वापरकर्ता माहिती जोडा</Button>
            </>
          )
        }
      />

      <DataTable
        columns={columns}
        fetcher={usersApi.list}
        params={{ roleId: roleFilter, grampanchayatId: grampanchayatFilter, status: status === 'all' ? '' : status }}
        filters={filterBar}
        reloadKey={crud.reloadKey}
        excelName="ग्रामपंचायत Users"
        caption="Users"
        searchPlaceholder="नाव, ई-मेल, मोबाईल…"
      />

      <Drawer
        open={drawer === 'form'}
        onClose={() => setDrawer(null)}
        width="max-w-4xl"
        title={v.id ? 'वापरकर्ता माहिती बदला' : 'नवीन वापरकर्ता माहिती जोडा'}
        description={elected ? 'निवडून आलेली भूमिका: एकच ग्रामपंचायत, ऑपरेटर/बँक माहिती आवश्यक नाही.' : 'सर्व * चिन्हांकित क्षेत्रे आवश्यक आहेत.'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrawer(null)}>रद्द करा</Button>
            <Button type="submit" form={FORM_ID} loading={form.saving}>साठवा (Save)</Button>
          </>
        }
      >
        <form id={FORM_ID} noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="flex flex-col gap-10">
          <FormSection icon={MapPinned} title="भूमिका व ग्रामपंचायत (Role & GP mapping)" description="Sarpanch / Deputy Sarpanch / Member = एकच ग्रामपंचायत">
            <div className="grid gap-5 sm:grid-cols-2">
              <FormField id="roleId" label="भूमिका (Role)" required error={form.errors.roleId}>
                {/* every active role from User Privileges; the menu scrolls once the list outgrows the space */}
                <Select id="roleId" placeholder="भूमिका निवडा" options={roleOpts} value={v.roleId} error={form.errors.roleId} isClearable={false} onChange={(x) => form.setField('roleId', x ? String(x) : '')} />
              </FormField>
              <FormField label="GP Status" required hint={elected ? 'निवडून आलेल्या भूमिकेसाठी Single' : 'Cluster = एकापेक्षा जास्त ग्रामपंचायती'}>
                <div role="radiogroup" aria-label="GP Status" className="inline-flex w-fit rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                  {[
                    ['single', 'Single'],
                    ['cluster', 'Cluster'],
                  ].map(([val, label]) => {
                    const active = (cluster ? 'cluster' : 'single') === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={elected && val === 'cluster'}
                        onClick={() => setGpStatus(val)}
                        className={`rounded-md px-4 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${active ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'}`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </FormField>
            </div>
            <div className="flex flex-col gap-3">
              {rows.map((r, i) => (
                <GpRow
                  key={r.key}
                  row={r}
                  index={i}
                  multi={cluster}
                  known={known}
                  onKnown={onKnown}
                  onChange={(nr) => {
                    setRows((rs) => rs.map((x) => (x.key === r.key ? nr : x)));
                    setRowsError('');
                  }}
                  onRemove={cluster && rows.length > 1 ? () => setRows((rs) => rs.filter((x) => x.key !== r.key)) : undefined}
                  error={i === rows.length - 1 ? rowsError : undefined}
                />
              ))}
              {cluster && (
                <Button variant="secondary" size="sm" icon={Plus} className="self-start" onClick={() => setRows((rs) => [...rs, newRow()])}>
                  आणखी ग्रामपंचायत जोडा (Add more GP)
                </Button>
              )}
            </div>
          </FormSection>

          <FormSection icon={UserRound} title="वैयक्तिक माहिती (Personal)">
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {field('fullName', 'पूर्ण नाव (Full name)', { required: true, className: 'sm:col-span-2', hint: 'नाव व वडिलांच्या नावासह पूर्ण नाव' })}
              {field('mothersName', 'आईचे नाव (Mother’s name)')}
              <FormField id="gender" label="लिंग (Gender)" required error={form.errors.gender}>
                <NativeSelect id="gender" placeholder="निवडा" options={GENDERS} value={v.gender} error={form.errors.gender} onChange={set('gender')} />
              </FormField>
              <FormField id="maritalStatus" label="वैवाहिक स्थिती (Marital status)">
                <NativeSelect id="maritalStatus" placeholder="निवडा" options={MARITAL} value={v.maritalStatus} onChange={set('maritalStatus')} />
              </FormField>
              {field('dob', 'जन्मतारीख (Date of birth)', { input: { type: 'date', max: new Date().toISOString().slice(0, 10) } })}
              <FormField id="bloodGroup" label="रक्त गट (Blood group)">
                <NativeSelect id="bloodGroup" placeholder="निवडा" options={BLOOD_GROUPS} value={v.bloodGroup} onChange={set('bloodGroup')} />
              </FormField>
              <FormField id="permanentAddress" label="कायमचा पत्ता (Permanent address)" className="sm:col-span-2 lg:col-span-3">
                <Textarea id="permanentAddress" rows={2} value={v.permanentAddress} onChange={set('permanentAddress')} />
              </FormField>
              <FormField id="currentAddress" label="सध्याचा पत्ता (Current address)" className="sm:col-span-2 lg:col-span-3">
                <Textarea id="currentAddress" rows={2} value={v.currentAddress} onChange={set('currentAddress')} />
              </FormField>
            </div>
          </FormSection>

          <FormSection icon={IdCard} title="संपर्क व ओळख (Contact & identity)">
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {field('mobile', 'संपर्क क्रमांक (Contact)', { required: true, className: 'lg:col-span-2', onBlur: () => checkAvailability(['mobile']), input: { inputMode: 'numeric', maxLength: 10, placeholder: '98XXXXXXXX' } })}
              {field('whatsapp', 'व्हाट्सअॅप क्रमांक', { className: 'lg:col-span-2', hint: 'संपर्क क्रमांकासारखाच — बदलल्यास स्वतंत्र राहील', input: { inputMode: 'numeric', maxLength: 10 } })}
              {field('pan', 'PAN', { input: { maxLength: 10, placeholder: 'ABCDE1234F', className: 'font-mono uppercase' } })}
              {derivedField('panLength', 'LEN PAN', derived.panLength)}
              {derivedField('panMid', 'MID PAN', derived.panMid)}
              {derivedField('panLast', 'LAST PAN', derived.panLast)}
              {field('aadhaar', 'आधार क्रमांक (Aadhaar)', { className: 'lg:col-span-3', input: { inputMode: 'numeric', maxLength: 12, className: 'font-mono' } })}
              {derivedField('aadhaarLength', 'LEN Aadhaar', derived.aadhaarLength)}
            </div>
          </FormSection>

          {!elected && (
            <>
              <FormSection icon={Building} title="ऑपरेटर व CSC (Operator & CSC)" description="Gram Sevak / Operator साठी — CSC ID आवश्यक">
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                  {field('lgdId', 'LGD ID', { input: { inputMode: 'numeric' } })}
                  {field('percentage', 'Percentage', { input: { inputMode: 'decimal', placeholder: '0.00' } })}
                  {field('uniqueNo', 'Unique No.')}
                  {field('csc2Id', 'CSC 2.0 ID')}
                  {field('cscId', 'CSC ID', { required: true, className: 'lg:col-span-2', hint: '१२ अंक', input: { inputMode: 'numeric', maxLength: 12, className: 'font-mono' } })}
                  {derivedField('cscLength', 'LEN CSC', derived.cscLength)}
                  {derivedField('cscMid', 'MID CSC', derived.cscMid)}
                  {field('cscCreatedOn', 'CSC ID creation date', { input: { type: 'date' } })}
                  <FormField id="cscActive" label="CSC ID active status">
                    <NativeSelect id="cscActive" placeholder="निवडा" options={CSC_STATUS} value={v.cscActive} onChange={set('cscActive')} />
                  </FormField>
                  {field('len1', 'LEN 1')}
                  {field('len2', 'LEN 2')}
                </div>
              </FormSection>

              <FormSection icon={CreditCard} title="बँक तपशील (Bank)">
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                  {field('bankName', 'Bank name', { className: 'lg:col-span-2' })}
                  {field('bankBranch', 'Branch', { className: 'lg:col-span-2' })}
                  {field('bankAccountNo', 'Account no.', { className: 'lg:col-span-2', input: { inputMode: 'numeric', className: 'font-mono' } })}
                  {field('ifsc', 'IFSC', { className: 'lg:col-span-2', input: { maxLength: 11, placeholder: 'SBIN0001234', className: 'font-mono uppercase' } })}
                  {derivedField('ifscLength', 'LEN IFSC', derived.ifscLength)}
                  {derivedField('ifscLeft', 'LEFT IFSC', derived.ifscLeft)}
                  {derivedField('ifscMid', 'MID IFSC', derived.ifscMid)}
                </div>
              </FormSection>
            </>
          )}

          <FormSection icon={KeyRound} title="लॉगिन (Login)" description="ई-मेल हा लॉगिन id आहे आणि unique असावा">
            <div className="grid gap-5 sm:grid-cols-2">
              {field('email', 'ई-मेल (Email)', { required: true, onBlur: () => checkAvailability(['email']), input: { type: 'email', autoComplete: 'off', placeholder: 'name@example.com' } })}
              {field('password', v.id ? 'नवीन पासवर्ड (Optional)' : 'पासवर्ड (Password)', {
                required: !v.id,
                hint: v.id ? 'रिकामे ठेवल्यास पासवर्ड बदलणार नाही' : 'किमान ८ अक्षरे, अक्षर व अंक',
                input: { type: 'password', autoComplete: 'new-password' },
              })}
            </div>
          </FormSection>
        </form>
      </Drawer>

      <Drawer open={drawer === 'view' && Boolean(viewing)} onClose={() => setDrawer(null)} title={viewing?.fullName} description={viewing?.email} width="max-w-3xl">
        {viewing && <UserDetail user={viewing} />}
      </Drawer>

      <ImportUsersModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onDone={crud.reload}
        roles={roleOpts}
      />
    </>
  );
}
