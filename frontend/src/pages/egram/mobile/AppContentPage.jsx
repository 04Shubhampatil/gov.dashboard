import { useCallback, useEffect, useMemo, useState } from 'react';
import { ImageIcon, ImagePlus, MapPinned, Pencil, Plus, Trash2 } from 'lucide-react';
import { useGp } from '../../../context/GpContext';
import { useAuth } from '../../../context/AuthContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Badge, Button, Card, Drawer, EmptyState, FormField, IconButton, Input, Skeleton, Switch, Tabs, Textarea, useConfirm } from '../../../components/ui';
import { notifySuccess, showApiError } from '../../../utils/notify';

const MODULE = 'mobile-content';
const MAX_MB = 6;

/** Field set per tab. `main` is the list title column. */
const KINDS = {
  banners: {
    label: 'बॅनर',
    one: 'बॅनर',
    icon: ImageIcon,
    main: 'title',
    empty: { title: 'बॅनर नाहीत', description: 'ॲपच्या मुख्य पानावर सरकणारे बॅनर येथे जोडा (फोटो आवश्यक).' },
    blank: { title: '', description: '', sortOrder: 0, isActive: true },
    fields: [
      { key: 'title', label: 'शीर्षक', required: true, max: 200, placeholder: 'उदा. स्वच्छ गाव अभियान' },
      { key: 'description', label: 'वर्णन', textarea: true, max: 500, placeholder: 'बॅनरवर दिसणारी दोन ओळींची माहिती' },
    ],
  },
  places: {
    label: 'पर्यटन स्थळे',
    one: 'पर्यटन स्थळ',
    icon: MapPinned,
    main: 'name',
    empty: { title: 'पर्यटन स्थळे नाहीत', description: 'गावातील मंदिरे, धरणे, किल्ले इ. भेट देण्याची ठिकाणे फोटोसह येथे जोडा.' },
    blank: { name: '', nameEn: '', category: '', description: '', sortOrder: 0, isActive: true },
    fields: [
      { key: 'name', label: 'स्थळाचे नाव (मराठी)', required: true, max: 200, placeholder: 'उदा. श्री भवानी माता मंदिर' },
      { key: 'nameEn', label: 'स्थळाचे नाव (English)', max: 200, placeholder: 'e.g. Bhavani Mata Temple' },
      { key: 'category', label: 'प्रकार', max: 100, placeholder: 'उदा. मंदिर / धरण / किल्ला' },
      { key: 'description', label: 'माहिती', textarea: true, max: 5000 },
    ],
  },
};

function Editor({ kind, api, item, onClose, onSaved }) {
  const k = KINDS[kind];
  const isNew = item === 'new';
  const [v, setV] = useState(k.blank);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setErrors({});
    setFile(null);
    if (!item) return;
    setV(isNew ? k.blank : Object.fromEntries(Object.keys(k.blank).map((f) => [f, item[f] ?? k.blank[f]])));
  }, [item, isNew, k]);
  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const pick = (f) => {
    if (!f) return;
    if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return setErrors((e) => ({ ...e, image: 'फोटो JPG / PNG / WebP असावा' }));
    if (f.size > MAX_MB * 1024 * 1024) return setErrors((e) => ({ ...e, image: `फोटो ${MAX_MB} MB पेक्षा लहान असावा` }));
    setErrors((e) => ({ ...e, image: undefined }));
    setFile(f);
  };

  const save = async () => {
    const errs = {};
    for (const f of k.fields) if (f.required && String(v[f.key] || '').trim().length < 2) errs[f.key] = `${f.label} आवश्यक`;
    if (isNew && !file) errs.image = 'फोटो निवडा';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const fields = { ...v, sortOrder: Number(v.sortOrder) || 0 };
      if (isNew) await api.create(fields, file);
      else await api.update(item.id, fields, file);
      notifySuccess(isNew ? `${k.one} जोडले` : `${k.one} अद्ययावत केले`);
      onSaved();
      onClose();
    } catch (e) {
      const details = e?.response?.data?.error?.details;
      if (Array.isArray(details)) setErrors(Object.fromEntries(details.map((d) => [d.field, d.message])));
      showApiError(e);
    } finally {
      setBusy(false);
    }
  };

  const img = preview || (!isNew && item?.imageUrl) || null;
  return (
    <Drawer
      open={Boolean(item)}
      onClose={onClose}
      title={isNew ? `नवीन ${k.one}` : `${k.one} बदला`}
      description="हे मोबाईल ॲपच्या नागरिक / अतिथी मुख्य पानावर दिसते."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>रद्द करा</Button>
          <Button onClick={save} loading={busy}>जतन करा</Button>
        </>
      }
    >
      <div className="space-y-4">
        <FormField id="mc-image" label="फोटो" required={isNew} error={errors.image} hint={`JPG / PNG / WebP, ${MAX_MB} MB पर्यंत. ${kind === 'banners' ? 'रुंद (उदा. 1200×500) फोटो चांगला दिसतो.' : 'चौरस किंवा उभा फोटो चांगला दिसतो.'}`}>
          <div className="flex items-start gap-4">
            <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 ${kind === 'banners' ? 'h-24 w-56' : 'h-28 w-28'}`}>
              {img ? <img src={img} alt="निवडलेला फोटो" className="h-full w-full object-cover" /> : <ImageIcon className="size-8 text-slate-300" aria-hidden="true" />}
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50">
              <ImagePlus className="size-4" aria-hidden="true" /> {img ? 'फोटो बदला' : 'फोटो निवडा'}
              <input id="mc-image" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
          </div>
        </FormField>
        {k.fields.map((f) => (
          <FormField key={f.key} id={`mc-${f.key}`} label={f.label} required={f.required} error={errors[f.key]}>
            {f.textarea ? (
              <Textarea id={`mc-${f.key}`} rows={3} maxLength={f.max} value={v[f.key] || ''} placeholder={f.placeholder} error={errors[f.key]} onChange={(e) => setV((x) => ({ ...x, [f.key]: e.target.value }))} />
            ) : (
              <Input id={`mc-${f.key}`} maxLength={f.max} value={v[f.key] || ''} placeholder={f.placeholder} error={errors[f.key]} onChange={(e) => setV((x) => ({ ...x, [f.key]: e.target.value }))} />
            )}
          </FormField>
        ))}
        <div className="grid grid-cols-2 gap-4">
          <FormField id="mc-sort" label="क्रम" hint="लहान क्रमांक आधी दिसतो" error={errors.sortOrder}>
            <Input id="mc-sort" type="number" min={0} max={9999} value={v.sortOrder} onChange={(e) => setV((x) => ({ ...x, sortOrder: e.target.value }))} />
          </FormField>
          <FormField id="mc-active" label="ॲपमध्ये दाखवा">
            <div className="flex h-10 items-center gap-2">
              <Switch checked={v.isActive} onChange={(on) => setV((x) => ({ ...x, isActive: on }))} label="ॲपमध्ये दाखवा" />
              <span className="text-sm text-slate-600">{v.isActive ? 'सुरू' : 'बंद'}</span>
            </div>
          </FormField>
        </div>
      </div>
    </Drawer>
  );
}

function Screen() {
  const { gp } = useGp();
  const { can } = useAuth();
  const confirm = useConfirm();
  const [kind, setKind] = useState('banners');
  const api = useMemo(() => egramApi.mobileContent(gp.id, kind), [gp.id, kind]);
  const [rows, setRows] = useState(null);
  const [counts, setCounts] = useState({});
  const [editing, setEditing] = useState(null);
  const k = KINDS[kind];

  const load = useCallback(() => {
    setRows(null);
    api.list()
      .then((r) => { setRows(r); setCounts((c) => ({ ...c, [kind]: r.length })); })
      .catch((e) => { showApiError(e); setRows([]); });
  }, [api, kind]);
  useEffect(load, [load]);
  useEffect(() => {
    // count for the other tab too
    const other = kind === 'banners' ? 'places' : 'banners';
    egramApi.mobileContent(gp.id, other).list().then((r) => setCounts((c) => ({ ...c, [other]: r.length }))).catch(() => {});
  }, [gp.id, kind]);

  const toggle = async (r) => {
    try {
      const u = await api.setStatus(r.id, !r.isActive);
      setRows((list) => list.map((x) => (x.id === r.id ? u : x)));
      notifySuccess(u.isActive ? 'ॲपमध्ये दिसेल' : 'ॲपमधून लपवले');
    } catch (e) {
      showApiError(e);
    }
  };
  const remove = async (r) => {
    if (!(await confirm({ title: `"${r[k.main]}" हटवायचे?`, description: 'हे ॲपमधून कायमचे काढले जाईल आणि फोटोही हटवला जाईल.', confirmLabel: 'हटवा', tone: 'danger' }))) return;
    try {
      await api.remove(r.id);
      notifySuccess(`${k.one} हटवले`);
      load();
    } catch (e) {
      showApiError(e);
    }
  };
  const closeEditor = useCallback(() => setEditing(null), []);

  return (
    <>
      <PageHeader
        title="ॲप बॅनर व पर्यटन स्थळे"
        subtitle="नागरिक सेवा (मोबाईल ॲप)"
        description="मोबाईल ॲपच्या नागरिक / अतिथी मुख्य पानावर दिसणारे बॅनर आणि गावातील भेट देण्याची ठिकाणे"
        actions={can(MODULE, 'create') ? <Button icon={Plus} onClick={() => setEditing('new')}>नवीन {k.one}</Button> : null}
      />
      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 p-4">
          <Tabs tabs={Object.entries(KINDS).map(([key, x]) => ({ key, label: x.label, count: counts[key] }))} value={kind} onChange={(x) => { setKind(x); setEditing(null); }} />
        </div>
        {!rows ? (
          <div className="p-4"><Skeleton className="h-48 w-full" /></div>
        ) : rows.length === 0 ? (
          <EmptyState icon={k.icon} title={k.empty.title} description={k.empty.description} className="py-12" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <caption className="sr-only">{k.label} यादी</caption>
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  {['फोटो', kind === 'banners' ? 'शीर्षक / वर्णन' : 'स्थळ / प्रकार', 'क्रम', 'ॲपमध्ये', ''].map((h, i) => <th key={i} scope="col" className="px-4 py-3 font-medium">{h}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      {r.imageUrl ? (
                        <a href={r.imageUrl} target="_blank" rel="noreferrer" className={`block overflow-hidden rounded-md border border-slate-200 bg-slate-100 ${kind === 'banners' ? 'h-14 w-32' : 'h-14 w-14'}`}>
                          <img src={r.imageUrl} alt={r[k.main]} className="h-full w-full object-cover" loading="lazy" />
                        </a>
                      ) : '—'}
                    </td>
                    <td className="max-w-md px-4 py-3">
                      <p className="font-medium text-slate-900">{r[k.main]}</p>
                      {kind === 'places' && (r.category || r.nameEn) && <p className="text-xs text-slate-500">{[r.category, r.nameEn].filter(Boolean).join(' · ')}</p>}
                      {r.description && <p className="line-clamp-2 text-xs text-slate-500">{r.description}</p>}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-600">{r.sortOrder}</td>
                    <td className="px-4 py-3">
                      {can(MODULE, 'toggle') ? (
                        <div className="flex items-center gap-2">
                          <Switch size="sm" checked={r.isActive} onChange={() => toggle(r)} label={`${r[k.main]} ॲपमध्ये दाखवा`} />
                          <span className="text-xs text-slate-500">{r.isActive ? 'सुरू' : 'बंद'}</span>
                        </div>
                      ) : (
                        <Badge tone={r.isActive ? 'success' : 'neutral'} dot>{r.isActive ? 'सुरू' : 'बंद'}</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        {can(MODULE, 'edit') && <IconButton icon={Pencil} label="बदला" tone="brand" onClick={() => setEditing(r)} />}
                        {can(MODULE, 'delete') && <IconButton icon={Trash2} label="हटवा" tone="danger" onClick={() => remove(r)} />}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Editor kind={kind} api={api} item={editing} onClose={closeEditor} onSaved={load} />
    </>
  );
}

/** ॲप बॅनर व पर्यटन स्थळे — home-screen banners and places to visit for the mobile app. */
export default function AppContentPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
