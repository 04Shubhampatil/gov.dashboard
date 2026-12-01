import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Camera, Clock, Loader2, Plus, UserCheck, UserX, Users } from 'lucide-react';
import { usersApi } from '../api/users';
import { rolesApi } from '../api/roles';
import { grampanchayatsApi } from '../api/grampanchayats';
import { pincodeApi } from '../api/pincode';
import { apiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import PageHeader from '../components/layout/PageHeader';
import DataTable from '../components/DataTable';
import RowActions from '../components/RowActions';
import UserDetail from '../components/users/UserDetail';
import { Badge, Button, Drawer, FormField, Input, NativeSelect, Select, StatCard, Switch, Textarea } from '../components/ui';
import useForm from '../utils/useForm';
import useCrud from '../utils/useCrud';
import { MSG } from '../utils/validation';
import { notifyError, notifySuccess, showApiError } from '../utils/notify';
import { toMarathiDigits } from '../utils/marathi';
import { GENDERS, initials, nz, userToInput } from '../utils/userFields';

const MODULE = 'users';
const FORM_ID = 'gp-user-form';
const EMPTY = {
  id: 0, firstName: '', middleName: '', email: '', pincode: '', state: '', districtName: '', taluka: '', officeName: '',
  address: '', dob: '', gender: '', password: '', mobile: '', roleId: '',
};
const MAX_PIC = 2 * 1024 * 1024;

export default function GpUsersPage() {
  const { id } = useParams();
  const gpId = Number(id);
  const { can } = useAuth();
  const [gp, setGp] = useState(null);
  const [stats, setStats] = useState(null);
  const [roles, setRoles] = useState([]);
  const [drawer, setDrawer] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [original, setOriginal] = useState(null);
  const [offices, setOffices] = useState([]);
  const [pinState, setPinState] = useState('idle'); // idle | loading | ok | notfound
  const [pic, setPic] = useState(null);
  const [picPreview, setPicPreview] = useState('');
  const crud = useCrud(usersApi, (r) => r.fullName);
  const fileRef = useRef(null);

  const form = useForm(EMPTY, {
    firstName: { required: true, rule: 'marathiname' },
    middleName: { rule: 'marathiname' },
    email: { required: true, rule: 'email', message: '*योग्य ई-मेल भरा' },
    pincode: { required: true, rule: 'pincode', message: '*६ अंकी पिनकोड भरा' },
    address: { required: true },
    dob: { required: true, rule: 'date' },
    gender: { required: true },
    mobile: { required: true, rule: 'mobileNumber', message: MSG.mobile },
    roleId: { required: true },
  });
  const v = form.values;

  useEffect(() => {
    grampanchayatsApi.get(gpId).then(setGp).catch((e) => showApiError(e, 'ग्रामपंचायत सापडली नाही'));
    rolesApi.options({ assignable: true }).then((r) => setRoles(r.map((x) => ({ value: x.id, label: x.nameMr ? `${x.nameMr} (${x.name})` : x.name })))).catch(() => {});
  }, [gpId]);

  useEffect(() => {
    usersApi.stats({ grampanchayatId: gpId }).then(setStats).catch(() => setStats({}));
  }, [gpId, crud.reloadKey]);

  useEffect(() => () => picPreview && URL.revokeObjectURL(picPreview), [picPreview]);

  const lookupPincode = async (pin) => {
    if (!/^\d{6}$/.test(pin)) return;
    setPinState('loading');
    try {
      const r = await pincodeApi.lookup(pin);
      form.setValues((x) => ({ ...x, state: r.state || '', districtName: r.district || '', taluka: r.taluka || '', officeName: (r.offices || []).includes(x.officeName) ? x.officeName : '' }));
      setOffices((r.offices || []).map((o) => ({ value: o, label: o })));
      setPinState('ok');
    } catch (err) {
      setOffices([]);
      form.setValues((x) => ({ ...x, state: '', districtName: '', taluka: '', officeName: '' }));
      setPinState(apiError(err).code === 'NOT_FOUND' ? 'notfound' : 'idle');
      if (apiError(err).code === 'NOT_FOUND') form.setErrors((e) => ({ ...e, pincode: '*हा पिनकोड सापडला नाही' }));
    }
  };

  const onPincode = (e) => {
    const pin = e.target.value.replace(/\D/g, '').slice(0, 6);
    form.setField('pincode', pin);
    if (pin.length === 6) lookupPincode(pin);
    else {
      setPinState('idle');
      setOffices([]);
    }
  };

  const pickPic = (f) => {
    if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return notifyError('फक्त JPG / PNG / WEBP फोटो चालेल');
    if (f.size > MAX_PIC) return notifyError('फोटो २ MB पेक्षा लहान असावा');
    setPic(f);
    setPicPreview(URL.createObjectURL(f));
  };

  const resetPic = (url = '') => {
    setPic(null);
    setPicPreview('');
    if (fileRef.current) fileRef.current.value = '';
    return url;
  };

  const openAdd = () => {
    form.reset(EMPTY);
    setOriginal(null);
    setOffices([]);
    setPinState('idle');
    resetPic();
    setDrawer('form');
  };

  const openEdit = async (row) => {
    try {
      const u = await usersApi.get(row.id);
      setOriginal(u);
      resetPic();
      const parts = (u.fullName || '').trim().split(/\s+/);
      form.reset({
        ...EMPTY,
        id: u.id,
        firstName: u.firstName || parts[0] || '',
        middleName: u.middleName ?? (u.firstName ? '' : parts.slice(1).join(' ')),
        email: u.email || '',
        pincode: u.pincode || '',
        state: u.state || '',
        districtName: u.districtName || '',
        taluka: u.taluka || '',
        officeName: u.officeName || '',
        address: u.address || '',
        dob: u.dob ? String(u.dob).slice(0, 10) : '',
        gender: u.gender || '',
        mobile: u.mobile || '',
        roleId: String(u.roleId ?? u.role?.id ?? ''),
      });
      setOffices(u.officeName ? [{ value: u.officeName, label: u.officeName }] : []);
      setPinState('idle');
      if (u.pincode) lookupPincode(u.pincode);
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
    const ok = form.validate({
      password: v.id ? { rule: 'password', message: '*किमान ८ अक्षरे, अक्षर व अंक आवश्यक' } : { required: true, rule: 'password', message: '*किमान ८ अक्षरे, अक्षर व अंक आवश्यक' },
    });
    if (!ok) return;
    if (pinState === 'notfound') return form.setErrors((e) => ({ ...e, pincode: '*हा पिनकोड सापडला नाही' }));

    // email + mobile must both be unique
    try {
      const r = await usersApi.checkAvailability({ email: v.email.trim().toLowerCase(), mobile: v.mobile, excludeId: v.id || undefined });
      const errs = {};
      if (r.emailTaken) errs.email = MSG.emailTaken;
      if (r.mobileTaken) errs.mobile = MSG.mobileTaken;
      if (Object.keys(errs).length) return form.setErrors((e) => ({ ...e, ...errs }));
    } catch {
      /* server validates again */
    }

    const base = original ? userToInput(original) : {};
    const ids = [...new Set([...(base.grampanchayatIds || []), gpId])];
    const body = {
      ...base,
      roleId: Number(v.roleId),
      gpStatus: original ? (ids.length > 1 ? 'cluster' : base.gpStatus || 'single') : 'single',
      grampanchayatIds: original ? ids : [gpId],
      firstName: v.firstName.trim(),
      middleName: nz(v.middleName),
      fullName: [v.firstName, v.middleName].map((s) => s.trim()).filter(Boolean).join(' '),
      email: v.email.trim().toLowerCase(),
      mobile: v.mobile,
      pincode: v.pincode,
      state: nz(v.state),
      districtName: nz(v.districtName),
      taluka: nz(v.taluka),
      officeName: nz(v.officeName),
      address: v.address.trim(),
      dob: v.dob,
      gender: v.gender,
    };
    if (v.password) body.password = v.password;

    let saved = null;
    const done = await form.submit(async () => {
      saved = v.id ? await usersApi.update(v.id, body) : await usersApi.create(body);
    });
    if (!done) return;
    const userId = saved?.id || v.id;
    if (pic && userId) {
      try {
        await usersApi.uploadProfilePic(userId, pic);
      } catch (err) {
        showApiError(err, 'वापरकर्ता साठवला, पण फोटो अपलोड झाला नाही');
      }
    }
    notifySuccess(v.id ? 'वापरकर्ता अद्ययावत केला' : 'नवीन वापरकर्ता जोडला');
    setDrawer(null);
    crud.reload();
  };

  const toggleVerify = async (row, next) => {
    try {
      await usersApi.setVerification(row.id, next);
      notifySuccess(next ? 'Verified' : 'Verification काढले');
      crud.reload();
    } catch (err) {
      showApiError(err);
    }
  };

  const title = gp ? `Users List – ${gp.division?.nameEn || ''} | ${gp.district?.nameEn || ''} | ${gp.nameEn}` : 'Users List';

  const columns = useMemo(
    () => [
      { header: 'Sr. No.', serial: true, sortKey: 'id', className: 'w-16' },
      {
        header: 'User',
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
              <p className="truncate text-xs text-slate-500">{r.email}</p>
            </div>
          </div>
        ),
        excel: (r) => r.fullName,
      },
      { header: 'Role', render: (r) => (r.role ? <Badge tone="brand">{r.role.nameMr || r.role.name}</Badge> : '—'), excel: (r) => r.role?.nameMr || r.role?.name },
      { header: 'Contact No', key: 'mobile', render: (r) => <span className="tabular-nums">{toMarathiDigits(r.mobile)}</span> },
      {
        header: 'Verified',
        key: 'isVerified',
        align: 'center',
        render: (r) => <Switch size="sm" checked={r.isVerified} disabled={!can(MODULE, 'toggle')} onChange={(next) => toggleVerify(r, next)} label={`Verify ${r.fullName}`} />,
        excel: (r) => (r.isVerified ? 'Verified' : 'Pending'),
      },
      { header: 'कृती', export: false, align: 'right', render: (r) => <RowActions module={MODULE} row={r} onView={openView} onEdit={openEdit} onToggle={crud.toggle} /> },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [can, crud.toggle]
  );

  const n = (x) => toMarathiDigits(x ?? 0);
  const fld = (name, label, opts = {}) => (
    <FormField id={name} label={label} required={opts.required} error={form.errors[name]} hint={opts.hint} className={opts.className}>
      <Input id={name} value={v[name]} error={form.errors[name]} onChange={opts.onChange || ((e) => form.setField(name, e.target.value))} {...opts.input} />
    </FormField>
  );
  const ro = (name, label) => (
    <FormField id={name} label={label}>
      <Input id={name} readOnly tabIndex={-1} value={v[name]} placeholder="पिनकोडवरून" className="bg-slate-50 dark:bg-slate-800/60" />
    </FormField>
  );
  const currentPic = picPreview || original?.profilePicUrl;

  return (
    <>
      <Link to="/masters/grampanchayat" className="mb-3 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-brand-600">
        <ArrowLeft className="size-4" aria-hidden="true" /> ग्रामपंचायत यादी
      </Link>
      <PageHeader
        title={title}
        subtitle={gp?.nameMr}
        description={gp ? `GP LGD ${gp.lgdCode} · ${gp.block?.nameMr || gp.block?.nameEn || ''}` : ''}
        actions={can(MODULE, 'create') && <Button icon={Plus} onClick={openAdd}>Add New User</Button>}
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={Users} label="Total Users" value={n(stats?.total)} loading={!stats} />
        <StatCard icon={UserCheck} accent="emerald" label="Active Users" value={n(stats?.active)} loading={!stats} />
        <StatCard icon={UserX} accent="slate" label="Inactive Users" value={n(stats?.inactive)} loading={!stats} />
        <StatCard icon={Clock} accent="amber" label="Verification Pending" value={n(stats?.verificationPending)} loading={!stats} />
      </div>

      <DataTable
        columns={columns}
        fetcher={usersApi.list}
        params={{ grampanchayatId: gpId }}
        reloadKey={crud.reloadKey}
        excelName={gp ? `Users - ${gp.nameEn}` : 'GP users'}
        caption={title}
        emptyDescription="या ग्रामपंचायतीसाठी अजून वापरकर्ते नाहीत."
      />

      <Drawer
        open={drawer === 'form'}
        onClose={() => setDrawer(null)}
        width="max-w-2xl"
        title={v.id ? 'Edit User' : 'Add New User'}
        description={gp ? `${gp.nameMr || gp.nameEn} ग्रामपंचायतीसाठी` : ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrawer(null)}>रद्द करा</Button>
            <Button type="submit" form={FORM_ID} loading={form.saving}>साठवा (Save)</Button>
          </>
        }
      >
        <form id={FORM_ID} noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="flex flex-col gap-6">
          <div className="flex items-center gap-4">
            {currentPic ? (
              <img src={currentPic} alt="Profile preview" className="size-16 rounded-full object-cover ring-2 ring-white shadow" />
            ) : (
              <span className="flex size-16 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-slate-800">
                <Camera className="size-6" aria-hidden="true" />
              </span>
            )}
            <div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm focus-within:ring-2 focus-within:ring-brand-500/50 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                <Camera className="size-4" aria-hidden="true" /> Profile pic
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => pickPic(e.target.files?.[0])} />
              </label>
              <p className="mt-1 text-xs text-slate-500">JPG / PNG / WEBP · ≤ 2 MB</p>
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            {fld('firstName', 'First Name', { required: true, input: { 'data-autofocus': true } })}
            {fld('middleName', 'Middle Name')}
            {fld('email', 'Email', { required: true, className: 'sm:col-span-2', input: { type: 'email', autoComplete: 'off', placeholder: 'name@example.com' } })}
            <FormField id="pincode" label="Pincode" required error={form.errors.pincode} hint={pinState === 'loading' ? 'शोधत आहे…' : pinState === 'ok' ? 'राज्य, जिल्हा, तालुका भरले' : '६ अंक टाइप करा'}>
              <div className="relative">
                <Input id="pincode" inputMode="numeric" maxLength={6} className="font-mono" value={v.pincode} error={form.errors.pincode} onChange={onPincode} placeholder="411001" />
                {pinState === 'loading' && <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-slate-400" aria-hidden="true" />}
              </div>
            </FormField>
            <FormField id="officeName" label="Office Name" hint={offices.length ? `${offices.length} offices` : undefined}>
              <NativeSelect id="officeName" placeholder={offices.length ? 'निवडा' : 'पिनकोड आधी भरा'} options={offices} value={v.officeName} disabled={!offices.length} onChange={(e) => form.setField('officeName', e.target.value)} />
            </FormField>
            {ro('state', 'State')}
            {ro('districtName', 'District')}
            {ro('taluka', 'Taluka')}
            <div className="hidden sm:block" />
            <FormField id="address" label="Address" required error={form.errors.address} className="sm:col-span-2">
              <Textarea id="address" rows={2} value={v.address} error={form.errors.address} onChange={(e) => form.setField('address', e.target.value)} />
            </FormField>
            {fld('dob', 'Birth Date', { required: true, input: { type: 'date', max: new Date().toISOString().slice(0, 10) } })}
            <FormField id="gender" label="Gender" required error={form.errors.gender}>
              <NativeSelect id="gender" placeholder="निवडा" options={GENDERS} value={v.gender} error={form.errors.gender} onChange={(e) => form.setField('gender', e.target.value)} />
            </FormField>
            {fld('mobile', 'Contact', { required: true, onChange: (e) => form.setField('mobile', e.target.value.replace(/\D/g, '')), input: { inputMode: 'numeric', maxLength: 10, placeholder: '98XXXXXXXX' } })}
            <FormField id="roleId" label="User Role" required error={form.errors.roleId}>
              <Select id="roleId" placeholder="भूमिका निवडा" options={roles} value={v.roleId} error={form.errors.roleId} isClearable={false} onChange={(x) => form.setField('roleId', x ? String(x) : '')} />
            </FormField>
            {!v.id && fld('password', 'Password', { required: true, hint: 'किमान ८ अक्षरे, अक्षर व अंक', input: { type: 'password', autoComplete: 'new-password' } })}
          </div>
        </form>
      </Drawer>

      <Drawer open={drawer === 'view' && Boolean(viewing)} onClose={() => setDrawer(null)} title={viewing?.fullName} description={viewing?.email} width="max-w-3xl">
        {viewing && <UserDetail user={viewing} />}
      </Drawer>
    </>
  );
}
