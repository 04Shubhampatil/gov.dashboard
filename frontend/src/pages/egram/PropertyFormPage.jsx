import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Calculator, Check, ExternalLink, Loader2, Pencil, Plus, Trash2, UserPlus, XCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useGp } from '../../context/GpContext';
import { egramApi } from '../../api/egram';
import { apiError } from '../../api/client';
import RequireGp from '../../components/egram/RequireGp';
import { Button, Card, EmptyState, FormField, IconButton, Input, Modal, NativeSelect, Select, Textarea } from '../../components/ui';
import cn from '../../components/ui/cn';
import useForm from '../../utils/useForm';
import { notifyError, notifySuccess, showApiError } from '../../utils/notify';
import { MODULE, rupee, sqft } from './PropertiesPage';

const EMPTY = {
  periodId: '', roadId: '', wardId: '', propertyNo: '', citySurveyNo: '', gatNo: '', hasToilet: '',
  ownerId: '', spouseId: '', occupantId: '', milkatTypeId: '', otherInfo: '',
  boundaryEast: '', boundaryWest: '', boundarySouth: '', boundaryNorth: '',
  exemptionId: '', usageId: '', rrRateId: '', partTypeId: '',
  formula: '1', applyWater: false, applyLight: true, applyHealth: true,
  waterType: '', nalCount: '', nalSize: '', nalHolderId: '', remarks: '',
  manualLight: false, manualHealth: false, manualWater: false, lightTax: '', healthTax: '', waterTax: '',
};
const EMPTY_FLOOR = { floor: '', milkatTypeId: '', usageId: '', rrRateId: '', unit: 'ft', length: '', width: '', ageMode: 'year', constructionYear: '', age: '' };
/** कालावधी chosen on opening: the नमुना ८ one, or the only one there is. */
const startPeriod = (l) => l.find((p) => p.cause === 'namuna8') || (l.length === 1 ? l[0] : null);
const REQUIRED = ['periodId', 'roadId', 'wardId', 'propertyNo', 'ownerId', 'occupantId'];
const s = (v) => (v === null || v === undefined ? '' : String(v));
const n = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
/** A floor's own land rate; '' = it follows the property's (the server stores that rate on the floor too). */
const ownRr = (f, p) => (f.rrRateId && f.rrRateId !== p.rrRateId ? String(f.rrRateId) : '');
const dec = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
const FT_PER_M = 3.28084;
/** The rates to choose from, with the floor's present one kept in the list when it is no longer active. */
const withCurrentRr = (list, id) => (!id || list.some((r) => String(r.value) === id) ? list : [...list, { value: id, label: 'सध्याचा दर (आता निष्क्रिय)' }]);
const areaOf = (f) => {
  const l = Number(f.length) || 0;
  const w = Number(f.width) || 0;
  return f.unit === 'm' ? l * FT_PER_M * (w * FT_PER_M) : l * w;
};

function Section({ title, description, children, actions }) {
  return (
    <Card className="p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </Card>
  );
}

function YesNo({ id, value, onChange, label }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium text-slate-700">{label}</legend>
      <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5" role="radiogroup" aria-labelledby={id}>
        {[
          [true, 'आहे'],
          [false, 'नाही'],
        ].map(([val, text]) => (
          <button
            key={text}
            type="button"
            role="radio"
            aria-checked={value === val}
            onClick={() => onChange(val)}
            className={cn('h-8 rounded-md px-4 text-sm font-medium transition-colors', value === val ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800')}
          >
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Small modal to register a person without leaving the form (नवीन नाव नोंदणी). */
function QuickPerson({ open, onClose, gpId, onCreated }) {
  const [v, setV] = useState({ name: '', mobile: '', gender: '' });
  const [err, setErr] = useState({});
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) {
      setV({ name: '', mobile: '', gender: '' });
      setErr({});
    }
  }, [open]);
  const save = async () => {
    const e = {};
    if (!v.name.trim()) e.name = 'नाव आवश्यक';
    if (v.mobile && !/^[6-9]\d{9}$/.test(v.mobile)) e.mobile = '१० अंकी मोबाईल क्रमांक';
    setErr(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      const p = await egramApi.master(gpId, 'persons').create({ name: v.name.trim(), mobile: v.mobile || null, gender: v.gender || null });
      notifySuccess('नाव नोंदवले');
      onCreated(p);
    } catch (x) {
      showApiError(x);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="नवीन नाव नोंदणी"
      description="पूर्ण माहिती नंतर 'नवीन नाव नोंदणी' पानावर भरता येईल."
      icon={<UserPlus className="size-5 text-ad-primary" aria-hidden="true" />}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>रद्द करा</Button>
          <Button loading={saving} onClick={save}>साठवा</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <FormField id="qp-name" label="व्यक्तीचे नाव" required error={err.name}>
          <Input id="qp-name" data-autofocus value={v.name} error={err.name} onChange={(e) => setV((x) => ({ ...x, name: e.target.value }))} />
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="qp-mobile" label="मोबाईल क्रमांक" error={err.mobile}>
            <Input id="qp-mobile" inputMode="numeric" maxLength={10} value={v.mobile} error={err.mobile} onChange={(e) => setV((x) => ({ ...x, mobile: e.target.value.replace(/\D/g, '') }))} />
          </FormField>
          <FormField id="qp-gender" label="लिंग">
            <NativeSelect id="qp-gender" placeholder="निवडा" options={[{ value: 'male', label: 'पुरुष' }, { value: 'female', label: 'स्त्री' }, { value: 'other', label: 'इतर' }]} value={v.gender} onChange={(e) => setV((x) => ({ ...x, gender: e.target.value }))} />
          </FormField>
        </div>
      </div>
    </Modal>
  );
}

function Screen() {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const { can } = useAuth();
  const { gp } = useGp();
  const api = useMemo(() => egramApi.properties(gp.id), [gp.id]);

  const [opts, setOpts] = useState(null);
  const [masters, setMasters] = useState(null); // new property: which masters are filled
  const [loadErr, setLoadErr] = useState(null);
  const [floors, setFloors] = useState([]);
  const [draft, setDraft] = useState(EMPTY_FLOOR);
  const [draftErr, setDraftErr] = useState({});
  const [editIdx, setEditIdx] = useState(null);
  const [calc, setCalc] = useState(null);
  const [calcBusy, setCalcBusy] = useState(false);
  const [noTaken, setNoTaken] = useState(false);
  const [quick, setQuick] = useState(null); // field the new person goes into
  const form = useForm(EMPTY, Object.fromEntries(REQUIRED.map((k) => [k, { required: true }])));
  const v = form.values;
  const set = form.setField;
  const sel = (k) => (x) => set(k, x === '' || x === null || x === undefined ? '' : String(x));

  // options + (edit) the property
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const o = await api.options();
        if (cancelled) return;
        setOpts(o);
        if (editing) {
          const p = await api.get(id);
          if (cancelled) return;
          form.reset({ ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, typeof EMPTY[k] === 'boolean' ? Boolean(p[k]) : s(p[k])])), hasToilet: p.hasToilet === null ? '' : p.hasToilet ? 'yes' : 'no', lightTax: s(p.totals?.lightTax), healthTax: s(p.totals?.healthTax), waterTax: s(p.totals?.waterTax) });
          setFloors(p.floors.map((f) => ({ floor: f.floor, milkatTypeId: s(f.milkatTypeId), usageId: s(f.usageId), rrRateId: ownRr(f, p), unit: f.unit, length: s(f.length), width: s(f.width), ageMode: f.constructionYear ? 'year' : 'age', constructionYear: s(f.constructionYear), age: s(f.age) })));
        } else {
          const n8 = startPeriod(o.periods);
          if (n8) set('periodId', String(n8.value));
        }
      } catch (err) {
        if (!cancelled) setLoadErr(apiError(err));
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, id]);

  // new property: every master must be filled first; checked again when the user comes back from the masters tab
  const loadMasters = useCallback(() => (editing ? Promise.resolve() : api.masters(v.periodId).then(setMasters).catch(() => {})), [api, editing, v.periodId]);
  useEffect(() => {
    loadMasters();
  }, [loadMasters]);
  const missingMasters = editing ? [] : (masters || []).filter((m) => !m.ready);
  const blocked = !editing && (missingMasters.length > 0 || calc?.warnings?.length > 0);
  useEffect(() => {
    if (!blocked) return undefined;
    const refresh = () => {
      loadMasters();
      api
        .options()
        .then((o) => {
          setOpts(o);
          const n8 = startPeriod(o.periods);
          if (!v.periodId && n8) form.setField('periodId', String(n8.value));
        })
        .catch(() => {});
    };
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blocked, loadMasters, api, v.periodId]);

  const floorBody = (f) => ({
    floor: f.floor,
    milkatTypeId: Number(f.milkatTypeId),
    usageId: n(f.usageId),
    rrRateId: n(f.rrRateId),
    unit: f.unit,
    length: Number(f.length),
    width: Number(f.width),
    constructionYear: f.ageMode === 'year' ? n(f.constructionYear) : null,
    age: f.ageMode === 'age' ? n(f.age) : null,
  });

  const draftBody = useCallback(
    () => ({
      periodId: n(v.periodId),
      rrRateId: n(v.rrRateId),
      usageId: n(v.usageId),
      exemptionId: n(v.exemptionId),
      formula: Number(v.formula) || 1,
      applyWater: v.applyWater,
      applyLight: v.applyLight,
      applyHealth: v.applyHealth,
      waterType: v.waterType || null,
      nalCount: n(v.nalCount),
      nalSize: v.nalSize || null,
      manualLight: v.manualLight,
      manualHealth: v.manualHealth,
      manualWater: v.manualWater,
      lightTax: n(v.lightTax),
      healthTax: n(v.healthTax),
      waterTax: n(v.waterTax),
      floors: floors.map(floorBody),
    }),
    [v, floors],
  );

  // live tax preview (server computes; debounced)
  const calcKey = JSON.stringify(draftBody());
  const reqRef = useRef(0);
  useEffect(() => {
    if (!opts) return undefined;
    if (!floors.length) {
      setCalc(null);
      return undefined;
    }
    const t = setTimeout(async () => {
      const my = ++reqRef.current;
      setCalcBusy(true);
      try {
        const r = await api.calc(JSON.parse(calcKey));
        if (my === reqRef.current) setCalc(r);
      } catch {
        /* preview only */
      } finally {
        if (my === reqRef.current) setCalcBusy(false);
      }
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calcKey, opts]);

  // fill manual fields with the computed value when switching to manual
  const toggleManual = (flag, field, computedKey) => (checked) => {
    set(flag, checked);
    if (checked && calc) set(field, s(calc.totals[computedKey]));
  };

  const checkNo = async () => {
    if (!v.propertyNo.trim()) return;
    try {
      const r = await api.checkNo(v.propertyNo.trim(), editing ? id : undefined);
      setNoTaken(!r.available);
    } catch {
      setNoTaken(false);
    }
  };

  /* ---- floor builder ---- */
  const startFloor = () => {
    setDraft({ ...EMPTY_FLOOR, milkatTypeId: v.milkatTypeId, usageId: v.usageId, floor: floors.length ? '' : 'ground' });
    setDraftErr({});
    setEditIdx(-1);
  };
  const saveFloor = () => {
    const e = {};
    if (!draft.floor) e.floor = 'मजला निवडा';
    if (!draft.milkatTypeId) e.milkatTypeId = 'मिळकत प्रकार निवडा';
    if (!(Number(draft.length) > 0)) e.length = 'लांबी भरा';
    if (!(Number(draft.width) > 0)) e.width = 'रुंदी भरा';
    const year = new Date().getFullYear();
    if (draft.ageMode === 'year' && draft.constructionYear && (Number(draft.constructionYear) < 1800 || Number(draft.constructionYear) > year)) e.constructionYear = `१८०० ते ${year} दरम्यान`;
    setDraftErr(e);
    if (Object.keys(e).length) return;
    setFloors((list) => (editIdx >= 0 ? list.map((f, i) => (i === editIdx ? draft : f)) : [...list, draft]));
    setEditIdx(null);
  };
  const removeFloor = (i) => setFloors((list) => list.filter((_, j) => j !== i));

  const label = (list, val) => list?.find((o) => String(o.value) === String(val))?.label;

  /* ---- save ---- */
  const save = async () => {
    if (missingMasters.length) {
      notifyError('आधी मास्टर्स भरा', missingMasters.map((m) => m.label).join(', '));
      return;
    }
    const water = !editing && v.applyWater && !v.manualWater;
    const okFields = form.validate(
      editing ? {} : { rrRateId: { required: true }, ...(water ? { waterType: { required: true } } : {}), ...(water && v.waterType !== 'none' ? { nalSize: { required: true } } : {}) },
    );
    if (!editing && calc?.warnings?.length) {
      notifyError('मास्टरमध्ये दर नाही', calc.warnings.join('; '));
      return;
    }
    if (!floors.length) notifyError('मजले / जागा', 'किमान एक मजला किंवा खुली जागा जोडा');
    if (!okFields || !floors.length || noTaken) return;
    const body = {
      ...draftBody(),
      wardId: Number(v.wardId),
      roadId: Number(v.roadId),
      propertyNo: v.propertyNo.trim(),
      citySurveyNo: v.citySurveyNo || null,
      gatNo: v.gatNo || null,
      hasToilet: v.hasToilet === '' ? null : v.hasToilet === 'yes',
      ownerId: Number(v.ownerId),
      spouseId: n(v.spouseId),
      occupantId: Number(v.occupantId),
      milkatTypeId: n(v.milkatTypeId),
      otherInfo: v.otherInfo || null,
      boundaryEast: v.boundaryEast || null,
      boundaryWest: v.boundaryWest || null,
      boundarySouth: v.boundarySouth || null,
      boundaryNorth: v.boundaryNorth || null,
      partTypeId: n(v.partTypeId),
      // the tap is always in the property owner's name; without a tap the stored value is left as it is
      nalHolderId: v.applyWater ? Number(v.ownerId) : n(v.nalHolderId),
      remarks: v.remarks || null,
    };
    const done = await form.submit(() => (editing ? api.update(id, body) : api.create(body)));
    if (done) {
      notifySuccess(editing ? 'मालमत्ता अद्ययावत केली' : 'मालमत्ता नोंदवली');
      navigate('/gp/n8/properties');
    }
  };

  if (!can(MODULE, editing ? 'edit' : 'create')) return <EmptyState title="परवानगी नाही" description="You do not have permission to perform this action." />;
  if (loadErr) return <EmptyState icon={AlertTriangle} title="माहिती मिळाली नाही" description={loadErr.message} action={<Link to="/gp/n8/properties" className="text-sm font-medium text-ad-primary">यादीकडे परत जा</Link>} />;
  if (!opts) {
    return (
      <div className="flex h-64 items-center justify-center text-slate-400" role="status" aria-label="लोड होत आहे">
        <Loader2 className="size-6 animate-spin" aria-hidden="true" />
      </div>
    );
  }

  const missingSetup = editing ? [!opts.periods.length && 'कालावधी', !opts.wards.length && 'वॉर्ड', !opts.roads.length && 'रस्ते'].filter(Boolean) : [];
  const t = calc?.totals;
  const personField = (k, text, required) => (
    <FormField id={k} label={text} required={required} error={form.errors[k]}>
      <div className="flex gap-2">
        <Select id={k} className="min-w-0 flex-1" options={opts.persons} value={v[k]} error={form.errors[k]} isClearable={!required} onChange={sel(k)} placeholder="नाव निवडा…" />
        {can('legacy-42', 'create') && <IconButton icon={UserPlus} label="नवीन नाव नोंदणी" tone="brand" className="mt-1" onClick={() => setQuick(k)} />}
      </div>
    </FormField>
  );

  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="flex flex-col gap-5 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link to="/gp/n8/properties" aria-label="मागे जा" className="inline-flex size-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50">
            <ArrowLeft className="size-4" aria-hidden="true" />
          </Link>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{editing ? `मालमत्ता क्र. ${v.propertyNo} — बदल` : 'नवीन मालमत्ता नोंदणी'}</h1>
            <p className="text-sm text-slate-500">नमुना क्रमांक ८ · मालमत्ता नोंदणी व कर आकारणी</p>
          </div>
        </div>
      </div>

      {!editing && masters && (
        <div role={missingMasters.length ? 'alert' : undefined} className="border-y border-slate-200 py-2.5 text-sm">
          {missingMasters.length > 0 && (
            <p className="mb-1.5 font-medium text-rose-700">लाल मास्टर्स भरल्याशिवाय मालमत्ता साठवता येणार नाही.{!v.periodId && missingMasters.some((m) => m.byPeriod) ? ' दरांसाठी आधी कालावधी निवडा.' : ''}</p>
          )}
          <ul className="flex flex-wrap items-center gap-x-5 gap-y-1.5" aria-label="आवश्यक मास्टर्स">
            {masters.map((m) => (
              <li key={m.key} className="inline-flex items-center gap-1.5">
                {m.ready ? <Check className="size-3.5 shrink-0 text-emerald-600" aria-label="भरले" /> : <XCircle className="size-3.5 shrink-0 text-rose-600" aria-label="भरलेले नाही" />}
                {m.ready ? (
                  <span className="text-slate-600">{m.label.replace(' माहिती', '')}</span>
                ) : (
                  <Link to={`/gp/n8/${m.key}`} target="_blank" className="inline-flex items-center gap-1 font-medium text-rose-700 underline" title={m.byPeriod && v.periodId ? 'निवडलेल्या कालावधीसाठी नोंद नाही' : undefined} aria-label={`${m.label} भरा (नवीन टॅब)`}>
                    {m.label.replace(' माहिती', '')} भरा <ExternalLink className="size-3" aria-hidden="true" />
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {form.errors.masters && missingMasters.length === 0 && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{form.errors.masters}</p>
      )}

      {missingSetup.length > 0 && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            आधी {missingSetup.join(', ')} माहिती नोंदवा — नमुना ८ च्या <Link className="font-semibold underline" to="/gp/n8/periods">मास्टर्स</Link> मध्ये.
          </p>
        </div>
      )}

      <Section title="मालमत्ता माहिती" description="कालावधी, स्थान व क्रमांक">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <FormField id="periodId" label="कालावधी" required error={form.errors.periodId}>
            <Select id="periodId" options={opts.periods} value={v.periodId} error={form.errors.periodId} isClearable={false} onChange={sel('periodId')} />
          </FormField>
          <FormField id="roadId" label="रस्त्याचे नाव / गल्लीचा क्रमांक" required error={form.errors.roadId}>
            <Select id="roadId" options={opts.roads} value={v.roadId} error={form.errors.roadId} isClearable={false} onChange={sel('roadId')} />
          </FormField>
          <FormField id="wardId" label="वॉर्ड क्रमांक" required error={form.errors.wardId}>
            <Select id="wardId" options={opts.wards} value={v.wardId} error={form.errors.wardId} isClearable={false} onChange={sel('wardId')} />
          </FormField>
          <FormField id="propertyNo" label="मालमत्ता क्रमांक" required error={form.errors.propertyNo || (noTaken && 'हा मालमत्ता क्रमांक आधीच नोंदवलेला आहे')}>
            <Input id="propertyNo" value={v.propertyNo} maxLength={30} error={form.errors.propertyNo || noTaken} onBlur={checkNo} onChange={(e) => { setNoTaken(false); set('propertyNo', e.target.value.replace(/[^0-9A-Za-z/\-.]/g, '')); }} />
          </FormField>
          <FormField id="citySurveyNo" label="सिटी सर्वे क्रमांक">
            <Input id="citySurveyNo" value={v.citySurveyNo} maxLength={50} onChange={(e) => set('citySurveyNo', e.target.value)} />
          </FormField>
          <FormField id="gatNo" label="गट क्रमांक / सर्वे क्रमांक">
            <Input id="gatNo" value={v.gatNo} maxLength={50} onChange={(e) => set('gatNo', e.target.value)} />
          </FormField>
          <FormField id="hasToilet" label="शौचालय">
            <NativeSelect id="hasToilet" placeholder="--निवडा--" options={[{ value: 'yes', label: 'आहे' }, { value: 'no', label: 'नाही' }]} value={v.hasToilet} onChange={(e) => set('hasToilet', e.target.value)} />
          </FormField>
        </div>
      </Section>

      <Section title="धारकांची माहिती" description="नाव यादीत नसल्यास शेजारील बटणाने नवीन नाव नोंदवा">
        <div className="grid gap-5 lg:grid-cols-3">
          {personField('ownerId', 'मालमत्ता धारकाचे नाव', true)}
          {personField('spouseId', 'पत्नीचे / वारसाचे नाव', false)}
          {personField('occupantId', 'भोगवटा धारकाचे नाव', true)}
        </div>
      </Section>

      <Section title="मिळकत माहिती" description="प्रकार, वापर, चतु:सीमा व कर प्रकार">
        <div className="grid gap-5 sm:grid-cols-2">
          <FormField id="milkatTypeId" label="मिळकत प्रकार" hint="नवीन मजल्यासाठी मूळ प्रकार म्हणून वापरला जातो">
            <Select id="milkatTypeId" options={opts.milkatTypes} value={v.milkatTypeId} onChange={sel('milkatTypeId')} />
          </FormField>
          <FormField id="usageId" label="मालमत्ता वापर">
            <Select id="usageId" options={opts.usages} value={v.usageId} onChange={sel('usageId')} />
          </FormField>
          <FormField id="rrRateId" label="मालमत्ता कर प्रकार (रेडिरेकनर दर)" required={!editing} error={form.errors.rrRateId} hint={label(opts.rrRates, v.rrRateId) ? `जमिनीचा दर ₹${opts.rrRates.find((r) => String(r.value) === v.rrRateId)?.annualRate} प्रति चौ.मी.` : 'जमिनीच्या मूल्यासाठी आवश्यक'}>
            <Select id="rrRateId" options={opts.rrRates} value={v.rrRateId} error={form.errors.rrRateId} onChange={(x) => { sel('rrRateId')(x); const r = opts.rrRates.find((o) => String(o.value) === String(x)); if (r?.partTypeId && !v.partTypeId) set('partTypeId', String(r.partTypeId)); }} />
          </FormField>
          <FormField id="partTypeId" label="रेडिरेकनर प्रमाणे भाग / उपविभाग">
            <Select id="partTypeId" options={opts.partTypes} value={v.partTypeId} onChange={sel('partTypeId')} />
          </FormField>
          <FormField id="exemptionId" label="करातून सुट / करपात्र जमिनी व इमारती" hint={opts.exemptions.find((e) => String(e.value) === v.exemptionId)?.exemptPercentage ? `एकूण करातून ${opts.exemptions.find((e) => String(e.value) === v.exemptionId).exemptPercentage}% सूट` : undefined}>
            <Select id="exemptionId" options={opts.exemptions} value={v.exemptionId} onChange={sel('exemptionId')} />
          </FormField>
          <FormField id="otherInfo" label="मिळकत इतर माहिती">
            <Input id="otherInfo" value={v.otherInfo} maxLength={255} onChange={(e) => set('otherInfo', e.target.value)} />
          </FormField>
        </div>
        <fieldset className="mt-6">
          <legend className="mb-3 text-sm font-semibold text-slate-800">चतु:सीमा</legend>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['boundaryEast', 'पूर्वेकडील'],
              ['boundaryWest', 'पश्चिमेकडील'],
              ['boundarySouth', 'दक्षिणेकडील'],
              ['boundaryNorth', 'उत्तरेकडील'],
            ].map(([k, l]) => (
              <FormField key={k} id={k} label={l}>
                <Input id={k} value={v[k]} maxLength={150} onChange={(e) => set(k, e.target.value)} />
              </FormField>
            ))}
          </div>
        </fieldset>
      </Section>

      <Section
        title="मजले / जागा"
        description="प्रत्येक मजला किंवा खुली जागा वेगळी जोडा. दर, घसारा व कर सर्व्हरवर आपोआप मोजले जातात."
        actions={editIdx === null && <Button icon={Plus} variant="secondary" onClick={startFloor}>मजला जोडा</Button>}
      >
        {editIdx !== null && (
          <div className="mb-5 rounded-xl border border-blue-100 bg-blue-50/50 p-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <FormField id="fl-floor" label="मजला" required error={draftErr.floor}>
                <NativeSelect id="fl-floor" data-autofocus placeholder="--निवडा--" options={opts.floors} value={draft.floor} error={draftErr.floor} onChange={(e) => setDraft((d) => ({ ...d, floor: e.target.value }))} />
              </FormField>
              <FormField id="fl-type" label="मिळकत प्रकार" required error={draftErr.milkatTypeId}>
                <Select id="fl-type" options={opts.milkatTypes} value={draft.milkatTypeId} error={draftErr.milkatTypeId} isClearable={false} onChange={(x) => setDraft((d) => ({ ...d, milkatTypeId: String(x) }))} />
              </FormField>
              <FormField id="fl-usage" label="मालमत्ता वापर">
                <Select id="fl-usage" options={opts.usages} value={draft.usageId} onChange={(x) => setDraft((d) => ({ ...d, usageId: x ? String(x) : '' }))} />
              </FormField>
              <FormField id="fl-age" label={draft.ageMode === 'year' ? 'बांधकाम वर्ष' : 'इमारतीचे वय (वर्षे)'} error={draftErr.constructionYear}>
                <div className="flex gap-2">
                  <div className="w-24 shrink-0">
                    <NativeSelect aria-label="वय कसे भरायचे" options={[{ value: 'year', label: 'वर्ष' }, { value: 'age', label: 'वय' }]} value={draft.ageMode} onChange={(e) => setDraft((d) => ({ ...d, ageMode: e.target.value }))} />
                  </div>
                  <Input
                    id="fl-age"
                    inputMode="numeric"
                    maxLength={4}
                    placeholder={draft.ageMode === 'year' ? 'उदा. 2015' : 'उदा. 10'}
                    value={draft.ageMode === 'year' ? draft.constructionYear : draft.age}
                    error={draftErr.constructionYear}
                    onChange={(e) => setDraft((d) => ({ ...d, [d.ageMode === 'year' ? 'constructionYear' : 'age']: e.target.value.replace(/\D/g, '') }))}
                  />
                </div>
              </FormField>
              <FormField id="fl-unit" label="क्षेत्रफळ एकक">
                <NativeSelect id="fl-unit" options={[{ value: 'ft', label: 'फूट' }, { value: 'm', label: 'मीटर' }]} value={draft.unit} onChange={(e) => setDraft((d) => ({ ...d, unit: e.target.value }))} />
              </FormField>
              <FormField id="fl-len" label="लांबी" required error={draftErr.length}>
                <Input id="fl-len" inputMode="decimal" value={draft.length} error={draftErr.length} onChange={(e) => setDraft((d) => ({ ...d, length: dec(e.target.value) }))} />
              </FormField>
              <FormField id="fl-wid" label="रुंदी" required error={draftErr.width}>
                <Input id="fl-wid" inputMode="decimal" value={draft.width} error={draftErr.width} onChange={(e) => setDraft((d) => ({ ...d, width: dec(e.target.value) }))} />
              </FormField>
              <FormField id="fl-area" label="क्षेत्रफळ (चौ.फू.)">
                <Input id="fl-area" readOnly value={areaOf(draft) ? areaOf(draft).toFixed(2) : ''} className="bg-slate-50 font-semibold" />
              </FormField>
              <FormField id="fl-rr" className="sm:col-span-2" label="या मजल्याचा रेडिरेकनर दर" hint="वेगळा असेल तरच निवडा; रिकामे ठेवल्यास वरील मालमत्तेचा दर लागू होतो">
                <Select id="fl-rr" options={withCurrentRr(opts.rrRates, draft.rrRateId)} value={draft.rrRateId} placeholder="मालमत्तेचाच दर" onChange={(x) => setDraft((d) => ({ ...d, rrRateId: x ? String(x) : '' }))} />
              </FormField>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEditIdx(null)}>रद्द करा</Button>
              <Button onClick={saveFloor}>{editIdx >= 0 ? 'मजला अद्ययावत करा' : 'यादीत जोडा'}</Button>
            </div>
          </div>
        )}

        {floors.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">अजून मजला / जागा जोडलेली नाही.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  {['अ.क्रं.', 'मजला', 'मिळकत व वापर', 'लांबी × रुंदी = क्षेत्रफळ', 'वर्ष / वय', 'दर (जमीन / बांधकाम / कर)', 'घसारा / भारांक', 'भांडवली मूल्य', 'इमारत कर', ''].map((h, i) => (
                    <th key={h || i} className={cn('px-3 py-2.5 font-medium', i >= 7 && i <= 8 && 'text-right')}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {floors.map((f, i) => {
                  const c = calc?.floors?.[i];
                  return (
                    <tr key={i} className="align-top">
                      <td className="px-3 py-2.5 text-slate-500">{i + 1}</td>
                      <td className="px-3 py-2.5 font-medium text-slate-900">{label(opts.floors, f.floor)?.split(' / ')[0]}</td>
                      <td className="px-3 py-2.5">
                        <span className="block">{label(opts.milkatTypes, f.milkatTypeId)}</span>
                        <span className="text-xs text-ad-primary">{label(opts.usages, f.usageId) || label(opts.usages, v.usageId) || '—'}</span>
                      </td>
                      <td className="px-3 py-2.5 tabular-nums">
                        {f.length} × {f.width} {f.unit === 'm' ? 'मी.' : 'फू.'}
                        <span className="block font-semibold">{sqft(areaOf(f))}</span>
                      </td>
                      <td className="px-3 py-2.5">{f.ageMode === 'year' ? f.constructionYear || '—' : `वय: ${f.age || 0} वर्षे`}</td>
                      <td className="px-3 py-2.5 text-xs leading-5">
                        {c ? (
                          <>
                            जमीन: <b>₹{c.landRate}</b>{f.rrRateId && ' (वेगळा दर)'}
                            <br />
                            बांधकाम: <b>{c.isOpenLand ? '—' : `₹${c.constructionRate}`}</b>
                            <br />
                            कर दर: <b>{c.taxRate}‰</b>
                          </>
                        ) : (
                          '…'
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-xs leading-5">{c ? (c.isOpenLand ? '—' : <>घसारा: <b>{c.depreciationPct}%</b><br />भारांक: <b>{c.usageFactor}</b></>) : '…'}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{c ? rupee(c.valuation) : '…'}</td>
                      <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{c ? rupee(c.tax) : '…'}</td>
                      <td className="px-2 py-1.5 text-right whitespace-nowrap">
                        <IconButton icon={Pencil} label="बदल" tone="brand" onClick={() => { setDraft(f); setDraftErr({}); setEditIdx(i); }} />
                        <IconButton icon={Trash2} label="हटवा" tone="danger" onClick={() => removeFloor(i)} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section
        title="कर आकारणी माहिती"
        description="कोणते कर लागू आहेत व मालमत्ता कर सूत्र"
        actions={calcBusy && <span className="inline-flex items-center gap-1.5 text-xs text-slate-500"><Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> गणना होत आहे…</span>}
      >
        <div className="grid gap-6 lg:grid-cols-[1fr_minmax(320px,420px)]">
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap gap-6">
              <YesNo id="applyWater" label="पाणीपट्टी कर आकारणी" value={v.applyWater} onChange={(x) => set('applyWater', x)} />
              <YesNo id="applyLight" label="दिवाबत्ती कर आकारणी" value={v.applyLight} onChange={(x) => set('applyLight', x)} />
              <YesNo id="applyHealth" label="आरोग्य कर आकारणी" value={v.applyHealth} onChange={(x) => set('applyHealth', x)} />
            </div>
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-slate-700">मालमत्ता कर सूत्र</legend>
              <div className="flex flex-col gap-2 sm:flex-row">
                {[
                  ['1', 'सूत्र १', 'जमिनीचे मूल्य + इमारतीचे मूल्य'],
                  ['2', 'सूत्र २', 'फक्त इमारतीचे मूल्य'],
                ].map(([val, title, desc]) => (
                  <label key={val} className={cn('flex flex-1 cursor-pointer items-start gap-2.5 rounded-lg border px-3.5 py-2.5', v.formula === val ? 'border-ad-primary bg-blue-50/60' : 'border-slate-200 hover:border-slate-300')}>
                    <input type="radio" name="formula" className="mt-1 accent-ad-primary" checked={v.formula === val} onChange={() => set('formula', val)} />
                    <span>
                      <span className="block text-sm font-semibold text-slate-900">{title}</span>
                      <span className="text-xs text-slate-500">{desc}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            {v.applyWater && (
              <div className="grid gap-5 sm:grid-cols-2">
                <FormField id="waterType" label="पाणीवापर प्रकार" required={!editing && !v.manualWater} error={form.errors.waterType}>
                  <NativeSelect id="waterType" placeholder="--निवडा--" options={opts.waterTypes} value={v.waterType} error={form.errors.waterType} onChange={(e) => set('waterType', e.target.value)} />
                </FormField>
                <FormField id="nalSize" label="नळ व्यास" required={!editing && !v.manualWater && v.waterType !== 'none'} error={form.errors.nalSize}>
                  <NativeSelect id="nalSize" placeholder="--निवडा--" options={opts.nalSizes} value={v.nalSize} error={form.errors.nalSize} onChange={(e) => set('nalSize', e.target.value)} />
                </FormField>
                <FormField id="nalCount" label="नळ संख्या">
                  <Input id="nalCount" inputMode="numeric" maxLength={2} value={v.nalCount} onChange={(e) => set('nalCount', e.target.value.replace(/\D/g, ''))} />
                </FormField>
                <FormField id="nalHolderId" label="नळ धारकाचे नाव">
                  <Input id="nalHolderId" readOnly value={label(opts.persons, v.ownerId) || ''} placeholder="आधी मालमत्ता धारक निवडा" className="bg-slate-50" />
                </FormField>
              </div>
            )}
            <FormField id="remarks" label="शेरा / बोजा नोंद">
              <Textarea id="remarks" rows={3} maxLength={2000} value={v.remarks} onChange={(e) => set('remarks', e.target.value)} />
            </FormField>
          </div>

          <aside className="rounded-xl border border-slate-200 bg-slate-50/70 p-4" aria-live="polite">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Calculator className="size-4 text-ad-primary" aria-hidden="true" /> कर गणना
            </h3>
            {!t ? (
              <p className="py-6 text-center text-sm text-slate-500">मजला जोडल्यावर कर येथे दिसेल.</p>
            ) : (
              <dl className="flex flex-col divide-y divide-slate-200 text-sm">
                <div className="flex justify-between py-2"><dt className="text-slate-600">एकूण क्षेत्रफळ</dt><dd className="tabular-nums">{sqft(t.totalAreaSqft)}</dd></div>
                <div className="flex justify-between py-2"><dt className="text-slate-600">भांडवली मूल्य</dt><dd className="font-medium tabular-nums">{rupee(t.valuation)}</dd></div>
                <div className="flex justify-between py-2"><dt className="text-slate-600">इमारत कर</dt><dd className="tabular-nums">{rupee(t.buildingTax)}</dd></div>
                <div className="flex justify-between py-2"><dt className="text-slate-600">पडसर / खुली जागा कर</dt><dd className="tabular-nums">{rupee(t.openLandTax)}</dd></div>
                {[
                  ['दिवाबत्ती कर', 'manualLight', 'lightTax', 'lightTax', v.applyLight],
                  ['आरोग्य कर', 'manualHealth', 'healthTax', 'healthTax', v.applyHealth],
                  ['पाणीपट्टी', 'manualWater', 'waterTax', 'waterTax', v.applyWater],
                ].map(([text, flag, field, key, applies]) => (
                  <div key={flag} className="flex items-center justify-between gap-2 py-2">
                    <dt className="text-slate-600">
                      {text}
                      {applies && (
                        <label className="ml-2 inline-flex items-center gap-1 text-[11px] text-slate-500">
                          <input type="checkbox" className="accent-ad-primary" checked={v[flag]} onChange={(e) => toggleManual(flag, field, key)(e.target.checked)} /> हाताने
                        </label>
                      )}
                    </dt>
                    <dd className="tabular-nums">
                      {v[flag] && applies ? (
                        <Input aria-label={text} inputMode="decimal" className="h-8 w-28 text-right" value={v[field]} onChange={(e) => set(field, dec(e.target.value))} />
                      ) : (
                        rupee(t[key])
                      )}
                    </dd>
                  </div>
                ))}
                {t.exemptionAmount > 0 && (
                  <div className="flex justify-between py-2"><dt className="text-slate-600">{t.exemptPercentage}% प्रमाणे सूट (−)</dt><dd className="tabular-nums text-emerald-700">−{rupee(t.exemptionAmount)}</dd></div>
                )}
                <div className="flex justify-between pt-3"><dt className="font-semibold text-slate-900">एकूण कर (Grand Total)</dt><dd className="text-lg font-bold text-slate-900 tabular-nums">{rupee(t.totalTax)}</dd></div>
              </dl>
            )}
            {calc?.warnings?.length > 0 && (
              <ul className="mt-3 flex flex-col gap-1.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                {calc.warnings.map((w) => (
                  <li key={w} className="flex gap-1.5"><AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden="true" />{w}</li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      </Section>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-slate-200 bg-white/95 backdrop-blur lg:pl-[var(--sidebar-w)]">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <p className="hidden text-sm text-slate-600 sm:block">
            {missingMasters.length > 0 ? <span className="font-medium text-rose-700">आधी {missingMasters.length} मास्टर्स भरा</span> : t ? <>एकूण कर: <b className="text-slate-900">{rupee(t.totalTax)}</b> · {floors.length} मजले</> : 'मजला जोडा'}
          </p>
          <div className="ml-auto flex gap-2">
            <Button variant="secondary" onClick={() => navigate('/gp/n8/properties')}>रद्द करा</Button>
            <Button type="submit" loading={form.saving} disabled={missingMasters.length > 0}>डेटा साठवा</Button>
          </div>
        </div>
      </div>

      <QuickPerson
        open={Boolean(quick)}
        onClose={() => setQuick(null)}
        gpId={gp.id}
        onCreated={(p) => {
          setOpts((o) => ({ ...o, persons: [...o.persons, { value: p.id, label: p.mobile ? `${p.name} (${p.mobile})` : p.name }] }));
          set(quick, String(p.id));
          setQuick(null);
        }}
      />
    </form>
  );
}

export default function PropertyFormPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
