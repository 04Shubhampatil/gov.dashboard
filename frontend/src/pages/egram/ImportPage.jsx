import { useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useGp } from '../../context/GpContext';
import { egramApi } from '../../api/egram';
import { apiError } from '../../api/client';
import { LAND_TYPES, PERIOD_CAUSES, TAX_TYPES } from '../../config/gpMasters';
import PageHeader from '../../components/layout/PageHeader';
import RequireGp from '../../components/egram/RequireGp';
import ReportTable, { Figures } from '../../components/egram/ReportTable';
import { Button, Card, EmptyState, FormField, Select } from '../../components/ui';
import { exportExcel, readExcel } from '../../utils/excel';
import { notifyError, notifySuccess, showApiError } from '../../utils/notify';

/** Columns of each sheet: [key sent to the server (backend egram/importData.js), header in Excel, example, required]. */
const PERIOD = ['period', 'कालावधी', '2023-2027', true];
const SHEETS = {
  periods: { label: '१. कालावधी', module: 'legacy-51', cols: [['cause', 'कालावधी कारण', 'नमुना नंबर 8 कालावधी', true], ['causeText', 'कारण तपशील', ''], ['fromDate', 'पासून', '01/04/2023', true], ['toDate', 'पर्यंत', '31/03/2027', true], ['durationText', 'कालावधी तपशील', '4 वर्षे']] },
  wards: { label: '२. वॉर्ड', module: 'legacy-49', cols: [['wardNo', 'वॉर्ड क्र.', '1', true], ['name', 'वॉर्डाचे नाव', 'वॉर्ड एक', true]] },
  roads: { label: '३. रस्ते', module: 'legacy-50', cols: [['name', 'रस्त्याचे नाव', 'मुख्य रस्ता', true]] },
  persons: { label: '४. नाव नोंदणी', module: 'legacy-42', cols: [['name', 'नाव', 'रामराव पाटील', true], ['mobile', 'मोबाईल', '9876543210'], ['gender', 'लिंग', 'पुरुष'], ['aadhaar', 'आधार क्रमांक', '']] },
  'tax-rates': { label: '५. कर दर (मिळकत)', module: 'legacy-53', cols: [PERIOD, ['milkatType', 'मिळकत प्रकार', 'आर सी सी पद्धतीचे बांधकाम', true], ['rate', 'कर दर', '1.2', true], ['constructionRate', 'बांधकाम दर', '']] },
  'rr-rates': { label: '६. रेडीरेकनर दर', module: 'legacy-55', cols: [['financialYear', 'आर्थिक वर्ष', '2026-27', true], ['partType', 'भाग / उपविभाग', 'गावठाण', true], ['landType', 'जमिनीचा प्रकार', 'जमिनीचे वार्षिक मूल्य दर', true], ['annualRate', 'वार्षिक मूल्य दर', '500', true]] },
  'light-health-rates': { label: '७. दिवाबत्ती / आरोग्य दर', module: 'legacy-52', cols: [PERIOD, ['taxType', 'कर प्रकार', 'दिवाबत्ती कर', true], ['fromSqft', 'क्षेत्र पासून (चौ.फू.)', '1', true], ['toSqft', 'क्षेत्र पर्यंत (चौ.फू.)', '300', true], ['minRate', 'किमान दर', ''], ['maxRate', 'कमाल दर', ''], ['rate', 'ठरवलेला दर', '50', true], ['resolutionNo', 'ठराव क्र.', ''], ['resolutionDate', 'ठराव दिनांक', '']] },
  'water-rates': { label: '८. पाणीपट्टी दर', module: 'legacy-54', cols: [PERIOD, ['waterType', 'पाणीपट्टी प्रकार', 'सामान्य पाणीपट्टी', true], ['nalSize', 'नळ व्यास', '१/२ इंच'], ['minRate', 'किमान दर', ''], ['rate', 'दर', '600', true], ['resolutionNo', 'ठराव क्र.', ''], ['resolutionDate', 'ठराव दिनांक', '']] },
  properties: {
    label: '९. मालमत्ता (नमुना ८)', module: 'legacy-44',
    note: 'एका मालमत्तेचे प्रत्येक मजल्यासाठी वेगळी ओळ, मालमत्ता क्र. तोच ठेवा. धारकाचे नाव यादीत नसल्यास आपोआप जोडले जाते.',
    cols: [['propertyNo', 'मालमत्ता क्र.', '101', true], ['wardNo', 'वॉर्ड क्र.', '1', true], ['road', 'रस्ता', 'मुख्य रस्ता', true], PERIOD, ['owner', 'मालमत्ता धारक', 'रामराव पाटील', true], ['occupant', 'भोगवटादार', 'खुद्द'], ['citySurveyNo', 'सिटी सर्वे क्र.', ''], ['gatNo', 'गट क्र.', ''], ['toilet', 'शौचालय आहे', 'होय'], ['rrRate', 'रेडीरेकनर दर', '2026-27 / गावठाण', true], ['formula', 'सूत्र', '1'], ['floor', 'मजला', 'तळ मजला', true], ['milkatType', 'मिळकत प्रकार', 'आर सी सी पद्धतीचे बांधकाम', true], ['usage', 'मालमत्ता वापर', 'निवासी', true], ['unit', 'मोजमाप (फूट/मीटर)', 'फूट'], ['length', 'लांबी', '30', true], ['width', 'रुंदी', '20', true], ['constructionYear', 'बांधकाम वर्ष', '2010'], ['waterType', 'पाणीपट्टी प्रकार', 'सामान्य पाणीपट्टी'], ['nalSize', 'नळ व्यास', '१/२ इंच'], ['remarks', 'शेरा', '']],
  },
};
const first = (l, sep) => l.map((x) => x.label.split(sep)[0]);
/** Words the server accepts in a dropdown column, from the same lists the forms use. */
const allowed = (o) => ({
  period: first(o.periods.filter((p) => p.cause === 'namuna8'), ' · '), wardNo: first(o.wards, ' · '), road: o.roads.map((x) => x.label),
  milkatType: o.milkatTypes.map((x) => x.label), usage: o.usages.map((x) => x.label), floor: first(o.floors, ' / '), waterType: o.waterTypes.map((x) => x.label), nalSize: o.nalSizes.map((x) => x.label),
  partType: o.partTypes.map((x) => x.label), rrRate: o.rrRates.map((x) => x.label.replace(/^(\S+) (.+) — (.+)$/, '$1 / $2 / $3')),
  cause: PERIOD_CAUSES.map((x) => x.label), taxType: TAX_TYPES.map((x) => x.label), landType: LAND_TYPES.map((x) => x.label), gender: ['पुरुष', 'स्त्री', 'इतर'],
});
const CHUNK = 200;
const norm = (s) => String(s ?? '').replace(/\*/g, '').replace(/\s+/g, ' ').trim();

/** Rows cut into requests; all rows of one property stay together. `at` = index in the whole sheet. */
function chunks(sheet, rows) {
  let order = rows.map((row, at) => ({ row, at }));
  if (sheet === 'properties') {
    const first = {};
    order.forEach(({ row, at }) => { first[norm(row.propertyNo)] ??= at; });
    order = order.sort((a, b) => first[norm(a.row.propertyNo)] - first[norm(b.row.propertyNo)] || a.at - b.at);
  }
  const out = [];
  for (const x of order) {
    const last = out[out.length - 1];
    const same = sheet === 'properties' && last && norm(last[last.length - 1].row.propertyNo) === norm(x.row.propertyNo);
    if (!last || (last.length >= CHUNK - 20 && !same) || last.length >= CHUNK) out.push([x]);
    else last.push(x);
  }
  return out;
}

function Screen() {
  const { gp } = useGp();
  const { can } = useAuth();
  const [sheet, setSheet] = useState('');
  const [file, setFile] = useState(null); // { name, rows, lineNos }
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState(null);
  const cfg = SHEETS[sheet];
  const [opts, setOpts] = useState(null);
  useEffect(() => { egramApi.properties(gp.id).options().then(setOpts).catch(() => {}); }, [gp.id, result]);
  const words = useMemo(() => (opts ? allowed(opts) : {}), [opts]);
  const lists = cfg ? cfg.cols.filter(([k]) => words[k]) : [];
  const options = Object.entries(SHEETS).filter(([, s]) => can(s.module, 'create')).map(([value, s]) => ({ value, label: s.label }));

  const template = () => exportExcel(`${cfg.label.replace(/^\S+ /, '')} — नमुना`, cfg.cols.map(([, h, , must]) => (must ? `${h} *` : h)), [cfg.cols.map((c) => c[2])]).catch(showApiError);
  const read = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setResult(null);
    setFile(null);
    try {
      const [heads = [], ...lines] = await readExcel(f);
      const at = cfg.cols.map(([key, label]) => [key, heads.findIndex((h) => norm(h) === norm(label))]);
      const missing = cfg.cols.filter(([key, , , must]) => must && at.find(([k]) => k === key)[1] < 0).map((c) => c[1]);
      if (missing.length) {
        notifyError('शीटमध्ये रकाने सापडले नाहीत', `${missing.join(', ')} — "नमुना शीट" डाउनलोड करून त्यातच माहिती भरा.`);
        return;
      }
      const rows = [];
      const lineNos = [];
      lines.forEach((l, i) => {
        if (!l.some((c) => norm(c))) return;
        rows.push(Object.fromEntries(at.filter(([, j]) => j >= 0).map(([k, j]) => [k, l[j] === undefined || l[j] === '' ? null : l[j]])));
        lineNos.push(i + 2);
      });
      if (!rows.length) notifyError('शीटमध्ये माहिती नाही');
      else setFile({ name: f.name, rows, lineNos });
    } catch (err) {
      notifyError('फाईल वाचता आली नाही', err.message);
    }
  };
  const run = async () => {
    const parts = chunks(sheet, file.rows);
    let saved = 0;
    const errors = [];
    try {
      for (let i = 0; i < parts.length; i += 1) {
        setBusy(`${i + 1} / ${parts.length}`);
        const r = await egramApi.importRows(gp.id, sheet, parts[i].map((x) => x.row)); // eslint-disable-line no-await-in-loop
        saved += r.saved;
        errors.push(...r.errors.map((e) => ({ lines: e.rows.map((k) => file.lineNos[parts[i][k].at]), message: e.message })));
      }
      if (saved) notifySuccess(`${saved} ओळी साठवल्या`);
    } catch (e) {
      errors.push({ lines: [], message: `आयात मध्येच थांबली: ${apiError(e).message}. आधी साठवलेल्या ओळी तशाच आहेत; तीच फाईल पुन्हा दिल्यास त्या दुबार जोडल्या जात नाहीत.` });
    } finally {
      setResult({ saved, errors });
      setFile(null);
      setBusy('');
    }
  };

  return (
    <>
      <PageHeader title="नमुना ८ माहिती Excel मधून आयात" subtitle="नमुना क्रमांक ८" description="क्रमाने भरा: आधी मास्टर (१ ते ८), शेवटी मालमत्ता. चुकीच्या ओळी वगळून बाकीच्या साठवल्या जातात." />
      <Card className="mb-5 p-5">
        <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <FormField id="im-sheet" label="काय आयात करायचे" required><Select id="im-sheet" options={options} value={sheet} isClearable={false} onChange={(x) => { setSheet(x); setFile(null); setResult(null); }} /></FormField>
          {cfg && <Button variant="secondary" icon={Download} onClick={template}>नमुना शीट डाउनलोड करा</Button>}
        </div>
        {cfg && (
          <>
            <p className="mt-4 text-sm text-slate-600">{cfg.note} यादीतून निवडायच्या रकान्यांत खालील शब्द जसेच्या तसे लिहा. दिनांक dd/mm/yyyy. उदाहरणाची ओळ काढून टाका.</p>
            {lists.length > 0 && (
              <details className="mt-3 rounded-lg border border-slate-200 p-3 text-sm">
                <summary className="cursor-pointer font-medium text-slate-800">या रकान्यांत चालणारे शब्द पहा</summary>
                <dl className="mt-3 space-y-3">
                  {lists.map(([k, label]) => (
                    <div key={k}>
                      <dt className="text-xs font-medium text-slate-500">{label}</dt>
                      <dd className="mt-0.5 text-slate-800">{words[k].length ? words[k].join(' | ') : <span className="text-rose-700">अजून एकही नोंद नाही — आधी हा मास्टर भरा</span>}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            )}
            <label className="mt-4 block text-sm">
              <span className="mb-1.5 block font-medium text-slate-700">Excel फाईल</span>
              <input type="file" accept=".xlsx,.xls,.csv" onChange={read} disabled={Boolean(busy)} className="block max-w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-200" />
            </label>
          </>
        )}
      </Card>
      {!cfg && <EmptyState icon={FileSpreadsheet} title="वर प्रकार निवडा" description="नमुना शीट डाउनलोड करा, माहिती भरा व अपलोड करा" />}
      {file && (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <Button icon={Upload} loading={Boolean(busy)} onClick={run}>{busy ? `साठवत आहे ${busy}` : `${file.rows.length} ओळी साठवा`}</Button>
            <span className="text-sm text-slate-500">{file.name} — पहिल्या १० ओळी तपासा</span>
          </div>
          <ReportTable caption="फाईलमधील माहिती" heads={['ओळ', ...cfg.cols.map((c) => c[1])]} rows={file.rows.slice(0, 10).map((r, i) => [file.lineNos[i], ...cfg.cols.map(([k]) => r[k])])} />
        </>
      )}
      {result && (
        <>
          <Figures items={[['साठवलेल्या ओळी', result.saved], ['अडलेल्या नोंदी', result.errors.length]]} />
          {result.errors.length > 0 && <ReportTable caption="त्रुटी" minWidth={500} heads={['Excel ओळ क्र.', 'कारण']} rows={result.errors.map((e) => [e.lines.join(', ') || '—', e.message])} />}
        </>
      )}
    </>
  );
}

export default function ImportPage() {
  return <RequireGp><Screen /></RequireGp>;
}
