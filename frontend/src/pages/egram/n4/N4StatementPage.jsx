import { useCallback, useEffect, useMemo, useState } from 'react';
import { Printer, Save, RotateCcw } from 'lucide-react';
import { useGp, gpPath } from '../../../context/GpContext';
import { useAuth } from '../../../context/AuthContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Badge, Button, Card, Checkbox, FormField, Input, Select, Skeleton, Textarea } from '../../../components/ui';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { dmy, esc, printDocument, rs, useFinancialYears } from '../../../utils/egramPrint';

const MODULE = 'legacy-44';
const dec = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
const toP = (v) => Math.round(Number(v || 0) * 100);
const AUTO = ['tax', 'nontax'];

/** Flattens the statement layout into the editable form state. */
function toForm(d) {
  const values = {};
  const override = {};
  for (const side of [d.liabilities, d.assets]) {
    for (const l of side.lines) {
      if (l.children) for (const c of l.children) values[c.key] = String(c.amount || '');
      else if (l.auto) { override[l.key] = l.overridden; values[l.key] = l.overridden ? String(l.amount) : ''; }
      else values[l.key] = String(l.amount || '');
    }
  }
  return { values, override, remarks: d.remarks || '' };
}

/** One side of the statement as an editable table; totals follow what is typed. */
function Side({ title, side, form, setValue, setOverride, registers, errors, readOnly, valueOf }) {
  let total = 0;
  const rows = [];
  for (const l of side.lines) {
    if (l.children) {
      const sub = l.children.reduce((s, c) => s + valueOf(c.key), 0);
      total += sub;
      rows.push(
        <tr key={l.no} className="bg-slate-50/60"><td className="px-3 py-2 font-medium text-slate-500">{l.no}</td><td colSpan={2} className="px-3 py-2 font-semibold text-slate-800">{l.label}</td></tr>,
        ...l.children.map((c) => (
          <tr key={c.key}>
            <td className="px-3 py-2 pl-6 text-slate-500">{c.no}</td>
            <td className="px-3 py-2 text-slate-700">{c.label}</td>
            <td className="w-44 px-3 py-1.5"><Amount id={c.key} label={c.label} value={form.values[c.key]} error={errors[`values.${c.key}`]} readOnly={readOnly} onChange={setValue(c.key)} /></td>
          </tr>
        )),
        <tr key={`${l.no}-t`} className="bg-slate-50 font-semibold text-slate-900"><td /><td className="px-3 py-2">{l.totalLabel}</td><td className="px-3 py-2 text-right tabular-nums">{rs(sub / 100)}</td></tr>,
      );
    } else if (l.auto) {
      const reg = registers[l.key];
      const own = form.override[l.key];
      total += valueOf(l.key);
      rows.push(
        <tr key={l.key}>
          <td className="px-3 py-2 font-medium text-slate-500">{l.no}</td>
          <td className="px-3 py-2 text-slate-700">
            <span className="font-medium text-slate-900">{l.label}</span>
            <span className="mt-0.5 block text-xs text-slate-500">{l.auto}: {rs(reg.amount)} ({reg.demands} मागण्या · मागणी {rs(reg.demand)} − वसूल {rs(reg.collected)})</span>
            {!readOnly && <span className="mt-1 block"><Checkbox checked={own} onChange={(e) => setOverride(l.key, e.target ? e.target.checked : Boolean(e))} label="स्वतः रक्कम लिहा" /></span>}
          </td>
          <td className="w-44 px-3 py-1.5">
            {own ? <Amount id={l.key} label={l.label} value={form.values[l.key]} error={errors[l.key === 'tax' ? 'taxOverride' : 'nontaxOverride']} readOnly={readOnly} onChange={setValue(l.key)} /> : <p className="px-1 text-right tabular-nums text-slate-900">{rs(reg.amount)} <Badge tone="brand">नोंदवहीतून</Badge></p>}
          </td>
        </tr>,
      );
    } else {
      total += valueOf(l.key);
      rows.push(
        <tr key={l.key}>
          <td className="px-3 py-2 font-medium text-slate-500">{l.no}</td>
          <td className="px-3 py-2 text-slate-700">{l.label}{l.hint && <span className="mt-0.5 block text-xs text-slate-500">({l.hint})</span>}</td>
          <td className="w-44 px-3 py-1.5"><Amount id={l.key} label={l.label} value={form.values[l.key]} error={errors[`values.${l.key}`]} readOnly={readOnly} onChange={setValue(l.key)} /></td>
        </tr>,
      );
    }
  }
  return (
    <Card className="overflow-hidden">
      <table className="w-full text-sm">
        <caption className="border-b border-slate-200 px-5 py-3 text-left text-sm font-semibold text-slate-800">{title}</caption>
        <thead className="bg-slate-50 text-left text-xs text-slate-500">
          <tr><th className="w-14 px-3 py-2.5 font-medium">अ.क्र</th><th className="px-3 py-2.5 font-medium">तपशील</th><th className="px-3 py-2.5 text-right font-medium">रक्कम (₹)</th></tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{rows}</tbody>
        <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-semibold text-slate-900">
          <tr><td /><td className="px-3 py-2.5">{side.totalLabel}</td><td className="px-3 py-2.5 text-right tabular-nums">{rs(total / 100)}</td></tr>
        </tfoot>
      </table>
    </Card>
  );
}

function Amount({ id, label, value, error, readOnly, onChange }) {
  if (readOnly) return <p className="px-1 text-right tabular-nums text-slate-900">{rs(value || 0)}</p>;
  return (
    <>
      <Input id={`n4-${id}`} aria-label={`${label} रक्कम`} inputMode="decimal" className="h-9 text-right tabular-nums" placeholder="0" value={value ?? ''} error={error} onChange={(e) => onChange(dec(e.target.value))} />
      {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
    </>
  );
}

/** Statement as the legacy printed form: दायित्वे and मत्ता side by side. */
function printHtml(d, gp) {
  const flat = (side) => side.lines.flatMap((l) => (l.children
    ? [[l.no, l.label, ''], ...l.children.map((c) => ['', `${c.no} ${c.label}`, rs(c.amount)]), ['', l.totalLabel, rs(l.total)]]
    : [[l.no, l.label + (l.hint ? ` (${l.hint})` : ''), rs(l.amount)]]));
  const a = flat(d.liabilities);
  const b = flat(d.assets);
  const n = Math.max(a.length, b.length);
  let rows = '';
  for (let i = 0; i < n; i += 1) {
    const x = a[i] || ['', '', ''];
    const y = b[i] || ['', '', ''];
    const tot = (r) => (/^एकूण/.test(r[1]) ? ' style="font-weight:700"' : '');
    rows += `<tr><td>${esc(x[0])}</td><td${tot(x)}>${esc(x[1])}</td><td class="n"${tot(x)}>${esc(x[2])}</td><td>${esc(y[0])}</td><td${tot(y)}>${esc(y[1])}</td><td class="n"${tot(y)}>${esc(y[2])}</td></tr>`;
  }
  rows += `<tr class="tot"><td></td><td>एकूण १ ते ७</td><td class="n">${rs(d.liabilities.total)}</td><td></td><td>एकूण १ ते ९</td><td class="n">${rs(d.assets.total)}</td></tr>`;
  return `<div class="doc"><h1>नमुना क्रमांक ४</h1><h2>पंचायतीची मत्ता व दायित्वे</h2>
<p class="sub">${esc(gpPath(gp))} · आर्थिक वर्ष ${esc(d.financialYear)} · दिनांक ${esc(dmy(d.asOn))} रोजी</p>
<table><thead><tr><th>अ.क्र (१)</th><th>दायित्वे (२)</th><th class="n">रक्कम (३)</th><th>अ.क्र (४)</th><th>मत्ता (५)</th><th class="n">रक्कम (६)</th></tr></thead><tbody>${rows}</tbody></table>
${d.remarks ? `<p class="note">शेरा: ${esc(d.remarks)}</p>` : ''}
<div class="sign"><span>सरपंच</span><span>ग्रामसेवक / ग्रामविकास अधिकारी</span></div></div>`;
}

function Screen() {
  const { gp } = useGp();
  const { can } = useAuth();
  const api = useMemo(() => egramApi.n4(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [fyId, setFyId] = useState('');
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const readOnly = !can(MODULE, 'edit');

  useEffect(() => {
    const cur = years.find((y) => y.isCurrent) || years[0];
    if (cur && !fyId) setFyId(String(cur.value));
  }, [years, fyId]);

  const load = useCallback(async () => {
    if (!fyId) return;
    setLoading(true);
    setErrors({});
    try {
      const d = await api.get({ financialYearId: fyId });
      setData(d);
      setForm(toForm(d));
    } catch (err) {
      showApiError(err);
    } finally {
      setLoading(false);
    }
  }, [api, fyId]);
  useEffect(() => { load(); }, [load]);

  const setValue = (k) => (v) => setForm((f) => ({ ...f, values: { ...f.values, [k]: v } }));
  const setOverride = (k, on) => setForm((f) => ({ ...f, override: { ...f.override, [k]: on }, values: { ...f.values, [k]: on ? String(data.registers[k].amount || '') : '' } }));
  const valueOf = (k) => (AUTO.includes(k) && !form.override[k] ? toP(data.registers[k].amount) : toP(form.values[k]));

  const save = async () => {
    setSaving(true);
    setErrors({});
    try {
      const values = Object.fromEntries(Object.entries(form.values).filter(([k]) => !AUTO.includes(k)).map(([k, v]) => [k, v === '' ? 0 : v]));
      const d = await api.save({
        financialYearId: fyId,
        values,
        taxOverride: form.override.tax ? form.values.tax || 0 : null,
        nontaxOverride: form.override.nontax ? form.values.nontax || 0 : null,
        remarks: form.remarks,
      });
      setData(d);
      setForm(toForm(d));
      notifySuccess('नमुना ४ साठवला');
    } catch (err) {
      const e = showApiError(err);
      if (e.details) setErrors(Object.fromEntries(e.details.map((x) => [x.field, x.message])));
    } finally {
      setSaving(false);
    }
  };
  const print = () => {
    try { printDocument(`नमुना ४ ${data.financialYear}`, printHtml(data, gp), { landscape: true }); } catch (e) { showApiError(e); }
  };

  return (
    <>
      <PageHeader
        title="पंचायतीची मत्ता व दायित्वे"
        subtitle="नमुना क्रमांक ४"
        description="आर्थिक वर्षअखेर (३१ मार्च) रोजीची स्थिती; 'कर' व 'करेतर' येणे रकमा नमुना ९ व ११ मागणीतून येतात"
        actions={data && <Button variant="secondary" icon={Printer} onClick={print} disabled={!data.saved}>प्रिंट</Button>}
      />
      <Card className="mb-5 flex flex-wrap items-end gap-4 p-5">
        <FormField id="n4-fy" label="आर्थिक वर्ष" required className="w-full sm:w-56"><Select id="n4-fy" options={years} value={fyId} isClearable={false} onChange={(v) => setFyId(v ? String(v) : '')} /></FormField>
        {data && (
          <p className="pb-2 text-sm text-slate-500">
            {data.saved ? <>शेवटचा बदल {dmy(data.updatedAt)}{data.updatedBy ? ` · ${data.updatedBy}` : ''}</> : <Badge tone="warning">या वर्षाचा नमुना ४ अजून साठवलेला नाही</Badge>}
            <span className="ml-3">{dmy(data.asOn)} रोजी</span>
          </p>
        )}
      </Card>
      {loading || !data || !form ? (
        <Skeleton className="h-96 w-full" />
      ) : (
        <>
          <div className="grid gap-5 xl:grid-cols-2">
            <Side title="दायित्वे" side={{ ...data.liabilities, totalLabel: 'एकूण १ ते ७' }} form={form} setValue={setValue} setOverride={setOverride} registers={data.registers} errors={errors} readOnly={readOnly} valueOf={valueOf} />
            <Side title="मत्ता (ग्रामपंचायतीला येणे असलेल्या रकमा व मालमत्ता)" side={{ ...data.assets, totalLabel: 'एकूण १ ते ९' }} form={form} setValue={setValue} setOverride={setOverride} registers={data.registers} errors={errors} readOnly={readOnly} valueOf={valueOf} />
          </div>
          <Card className="mt-5 p-5">
            <FormField id="n4-remarks" label="शेरा" error={errors.remarks}>
              <Textarea id="n4-remarks" rows={2} maxLength={500} value={form.remarks} readOnly={readOnly} onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))} />
            </FormField>
            {!readOnly && (
              <div className="mt-4 flex flex-wrap justify-end gap-3">
                <Button variant="secondary" icon={RotateCcw} onClick={load} disabled={saving}>बदल रद्द करा</Button>
                <Button icon={Save} onClick={save} loading={saving}>साठवा</Button>
              </div>
            )}
          </Card>
        </>
      )}
    </>
  );
}

export default function N4StatementPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
