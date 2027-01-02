import { useEffect, useMemo, useState } from 'react';
import { Download, Upload, X } from 'lucide-react';
import { egramApi } from '../../api/egram';
import { apiError } from '../../api/client';
import { Button, Card, FormField, Select } from '../ui';
import { readExcel } from '../../utils/excel';
import { toMarathiDigits } from '../../utils/marathi';
import { notifyError, notifySuccess, showApiError } from '../../utils/notify';
import { two, whole } from '../../utils/rateSheet';
import { differences, propertyRows, readPropertySheet } from '../../utils/propertySheet';

const SAMPLE = '/sample/malmatta-kar-akarni.xlsx';
const CHUNK = 180; // the server takes 200 rows at a time
const SHOWN = 100;
const cell = 'border border-slate-300 px-1.5 py-1.5';
const mr = toMarathiDigits;

/** [{ i, rows }] cut into requests; the floors of a property stay together. Each answer comes back with the property's index `i`. */
async function inParts(list, send, onPart) {
  let part = [];
  const flush = async () => {
    if (!part.length) return;
    const owner = part.flatMap((p) => p.rows.map(() => p.i));
    const now = part;
    part = [];
    await onPart(await send(now.flatMap((p) => p.rows)), owner, now);
  };
  for (const p of list) {
    if (part.reduce((s, x) => s + x.rows.length, 0) + p.rows.length > CHUNK) await flush();
    part.push(p);
  }
  await flush();
}

/** Excel sheet of properties (नमुना Excel or the नमुना ८ register) → new properties. Area and taxes are calculated by the server, shown first and saved only on the button. */
export default function PropertySheetImport({ gp, options, onSaved, onClose }) {
  const [rates, setRates] = useState(null);
  const [choice, setChoice] = useState({ periodId: '', wardId: '', roadId: '', rrRateId: '' });
  const [types, setTypes] = useState({}); // description in the file → मिळकत प्रकार picked by the user
  const [file, setFile] = useState(null); // { name, items }
  const [calc, setCalc] = useState({}); // index of the property → { floors, totals } | { message }
  const [failed, setFailed] = useState({}); // index → reason the server gave while saving
  const [busy, setBusy] = useState('');

  useEffect(() => {
    const all = (path) => egramApi.master(gp.id, path).list({ page: 1, limit: 1000, status: 'active' }).then((r) => r.data).catch(() => []);
    Promise.all([all('tax-rates'), all('water-rates')]).then(([taxRates, waterRates]) => setRates({ taxRates, waterRates }));
  }, [gp.id]);
  useEffect(() => {
    if (!options.periods) return;
    const only = (l) => (l.length === 1 ? String(l[0].value) : '');
    const n8 = options.periods.find((p) => p.cause === 'namuna8');
    setChoice({ periodId: n8 ? String(n8.value) : only(options.periods), wardId: only(options.wards), roadId: only(options.roads), rrRateId: only(options.rrRates) });
  }, [options]);

  const plans = useMemo(() => (file && rates && options.periods ? file.items.map((x) => propertyRows(x, { ...options, ...rates }, choice, types)) : []), [file, rates, options, choice, types]);
  const unknown = [...new Map(plans.flatMap((p) => p.names).map((n) => [n.name, n.typeId])).entries()];

  useEffect(() => {
    let live = true;
    setCalc({});
    setFailed({});
    const ready = plans.map((p, i) => ({ i, rows: p.rows, error: p.error })).filter((p) => !p.error);
    if (!ready.length) return undefined;
    setBusy('calc');
    inParts(ready, (rows) => (live ? egramApi.previewProperties(gp.id, rows) : []), (answer, owner) => {
      if (live) setCalc((c) => ({ ...c, ...Object.fromEntries(answer.map((a) => [owner[a.rows[0]], a])) }));
    })
      .catch((e) => live && showApiError(e))
      .finally(() => live && setBusy(''));
    return () => { live = false; setBusy(''); };
  }, [plans, gp.id]);

  const good = plans.map((p, i) => ({ i, rows: p.rows })).filter(({ i }) => calc[i]?.totals);

  const read = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setFile(null);
    setTypes({});
    try {
      const items = readPropertySheet(await readExcel(f));
      if (!items) notifyError('फाईलमध्ये नोंदवहीचा तक्ता सापडला नाही', '"मालमत्ता क्र.", "बांधकाम वर्ष", "मालकाचे नाव" व "क्षेत्रफळ" हे रकाने हवेत. "नमुना Excel" डाउनलोड करून त्यात माहिती भरा.');
      else if (!items.length) notifyError('तक्त्यात एकही मालमत्ता भरलेली नाही');
      else setFile({ name: f.name, items });
    } catch (err) {
      notifyError('फाईल वाचता आली नाही', err.message);
    }
  };

  const save = async () => {
    setBusy('save');
    const done = new Set();
    const errors = {};
    try {
      await inParts(good, (rows) => egramApi.importRows(gp.id, 'properties', rows), (r, owner, part) => {
        r.errors.forEach((x) => { errors[owner[x.rows[0]]] = x.message; });
        part.forEach((p) => { if (!errors[p.i]) done.add(p.i); });
      });
    } catch (err) {
      notifyError('साठवणे मध्येच थांबले', `${apiError(err).message} आधी साठवलेल्या मालमत्ता तशाच आहेत.`);
    }
    if (done.size) {
      notifySuccess(`${mr(done.size)} मालमत्ता साठवल्या`);
      onSaved();
    }
    const left = file.items.filter((_, i) => !done.has(i));
    setBusy('');
    if (!left.length) setFile(null);
    else if (done.size) setFile({ ...file, items: left }); // the rest is calculated again and shows its reason
    else setFailed(errors);
  };

  const pick = (key, label, list) => (
    <FormField id={`ps-${key}`} label={label} required={key === 'periodId'}>
      <Select id={`ps-${key}`} options={list} value={choice[key]} isClearable={false} onChange={(v) => setChoice((c) => ({ ...c, [key]: v ? String(v) : '' }))} />
    </FormField>
  );

  return (
    <Card className="mb-5 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Excel मधून मालमत्ता आयात</h2>
          <p className="mt-0.5 max-w-3xl text-sm text-slate-500">नमुना Excel मध्ये मालमत्ता भरून ती फाईल निवडा; नमुना ८ कर आकारणी नोंदवहीची फाईलही चालते. क्षेत्रफळ, भांडवली मूल्य व सर्व कर गावाच्या दरांवरून आपोआप काढले जातात; साठवण्यापूर्वी ते खाली दिसतील.</p>
        </div>
        <div className="flex gap-2">
          <a href={SAMPLE} download="मालमत्ता कर आकारणी — नमुना.xlsx" className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"><Download className="size-4" aria-hidden="true" />नमुना Excel</a>
          <Button variant="secondary" icon={X} onClick={onClose}>बंद करा</Button>
        </div>
      </div>
      <p className="mt-4 text-sm text-slate-600">फाईलमध्ये वॉर्ड, रस्ता किंवा जमीन दर लिहिलेला नसेल तर खाली निवडलेला वापरला जाईल.</p>
      <div className="mt-3 grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {pick('periodId', 'कालावधी', options.periods || [])}
        {pick('wardId', 'वॉर्ड', options.wards)}
        {pick('roadId', 'रस्ता', options.roads)}
        {pick('rrRateId', 'जमीन दर (रेडिरेकनर)', (options.rrRates || []).map((r) => ({ value: r.value, label: `${r.label} (${r.annualRate})` })))}
      </div>
      <label className="mt-4 block text-sm">
        <span className="mb-1.5 block font-medium text-slate-700">Excel फाईल</span>
        <input type="file" accept=".xlsx,.xls,.csv" onChange={read} disabled={Boolean(busy) || !rates} className="block max-w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-200" />
      </label>

      {file && (
        <div className="mt-5">
          {unknown.length > 0 && (
            <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-4">
              <p className="text-sm font-medium text-amber-900">ही वर्णने मिळकत प्रकारांच्या यादीत नाहीत. कर योग्य निघण्यासाठी प्रत्येकाचा प्रकार तपासा.</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {unknown.map(([name, typeId]) => (
                  <FormField key={name} id={`ps-type-${name}`} label={name || 'वर्णन न लिहिलेल्या मालमत्ता'}>
                    <Select id={`ps-type-${name}`} options={options.milkatTypes} value={typeId ?? ''} placeholder="मिळकत प्रकार निवडा" isClearable={false} onChange={(v) => setTypes((t) => ({ ...t, [name]: v }))} />
                  </FormField>
                ))}
              </div>
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] border-collapse text-center text-[13px] text-slate-900">
              <caption className="sr-only">फाईलमधील मालमत्ता व काढलेला कर</caption>
              <thead className="bg-slate-100">
                <tr>
                  {['मिळकत क्र.', 'मालमत्तेचे वर्णन', 'बांध वर्ष', 'क्षे. (चौ.फु.) [चौ.मी.]'].map((h) => <th key={h} rowSpan={2} className={cell}>{h}</th>)}
                  <th colSpan={2} className={cell}>रेडीरेकनर दर</th>
                  {['घसारा दर', 'भारांक', 'भांडवली मूल्य', 'कराचा दर'].map((h) => <th key={h} rowSpan={2} className={cell}>{h}</th>)}
                  <th colSpan={5} className={cell}>कराची रक्कम (रुपये)</th>
                </tr>
                <tr>{['जमीन', 'बांधकाम', 'घरपट्टी', 'दिवा', 'आरोग्य', 'पाणी', 'एकुण'].map((h) => <th key={h} className={cell}>{h}</th>)}</tr>
              </thead>
              {file.items.slice(0, SHOWN).map((x, i) => {
                const c = calc[i];
                const why = plans[i]?.error || c?.message || failed[i];
                const t = c?.totals;
                const notes = t ? differences(x, c) : [];
                return (
                  <tbody key={x.lineNo}>
                    <tr className="bg-sky-50 text-left">
                      <td colSpan={15} className={cell}>
                        <b>मि.क्र. {mr(x.no) || '—'} · {[x.owner, x.spouse, x.others].filter(Boolean).join(', ') || '—'}</b>
                        {why && <span className="mt-0.5 block text-rose-700">Excel ओळ {mr(x.lineNo)}: {mr(why)}</span>}
                        {notes.length > 0 && <span className="mt-0.5 block text-xs text-amber-800">{mr(notes.join(' · '))}</span>}
                      </td>
                    </tr>
                    {x.floors.map((f, j) => {
                      const d = c?.floors?.[j];
                      return (
                        <tr key={f.lineNo} className="tabular-nums">
                          {j === 0 && <td rowSpan={x.floors.length} className={cell}>{mr(x.no)}</td>}
                          <td className={cell}>{f.desc}</td>
                          <td className={cell}>{mr(f.year) || '—'}</td>
                          <td className={cell}>{d ? `${two(d.length)} * ${two(d.width)}${d.unit === 'm' ? ' मी.' : ''} = ${two(d.areaSqft)} [${two(d.areaSqm)}]` : mr(f.area)}</td>
                          {d ? [whole(d.landRate), whole(d.constructionRate), d.isOpenLand ? '—' : two(d.depreciationPct / 100), two(d.usageFactor), mr(Math.round(d.valuation)), mr(d.taxRate)].map((v, k) => <td key={k} className={cell}>{v}</td>) : <td colSpan={6} className={cell}>{why ? '—' : 'हिशोब होत आहे…'}</td>}
                          {j === 0 && (t ? [t.buildingTax + t.openLandTax, t.lightTax, t.healthTax, t.waterTax, t.totalTax] : Array(5).fill(null)).map((v, k) => <td key={k} rowSpan={x.floors.length} className={`${cell} ${k === 0 || k === 4 ? 'font-semibold' : ''}`}>{v === null ? '—' : whole(v)}</td>)}
                        </tr>
                      );
                    })}
                  </tbody>
                );
              })}
            </table>
          </div>
          {file.items.length > SHOWN && <p className="mt-2 text-sm text-slate-500">पहिल्या {mr(SHOWN)} मालमत्ता दाखवल्या आहेत; फाईलमध्ये एकूण {mr(file.items.length)} आहेत.</p>}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button icon={Upload} loading={Boolean(busy)} disabled={Boolean(busy) || !good.length} onClick={save}>{mr(good.length)} मालमत्ता साठवा</Button>
            <Button variant="secondary" disabled={busy === 'save'} onClick={() => setFile(null)}>रद्द करा</Button>
            <span className="text-sm text-slate-500">
              {file.name}
              {!busy && good.length < file.items.length && <b className="font-medium text-rose-700"> · {mr(file.items.length - good.length)} मालमत्तांत त्रुटी — त्या साठवल्या जाणार नाहीत</b>}
            </span>
          </div>
        </div>
      )}
    </Card>
  );
}
