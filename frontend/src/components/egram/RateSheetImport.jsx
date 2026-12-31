import { useEffect, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { egramApi } from '../../api/egram';
import { apiError } from '../../api/client';
import { financialYearsApi } from '../../api/financialYears';
import { Button, Card, FormField, Select } from '../ui';
import { exportCells, readExcel } from '../../utils/excel';
import { LIGHT_HEALTH_SHEET } from '../../utils/lightHealthSheet';
import { RR_RATE_SHEET } from '../../utils/rrRateSheet';
import { TAX_RATE_SHEET } from '../../utils/taxRateSheet';
import { WATER_RATE_SHEET } from '../../utils/waterRateSheet';
import { toMarathiDigits } from '../../utils/marathi';
import { periodTitle, two } from '../../utils/rateSheet';
import { notifyError, notifySuccess, showApiError } from '../../utils/notify';

/** Masters with an Excel import on their own page, by path of the page. */
export const RATE_SHEETS = Object.fromEntries([LIGHT_HEALTH_SHEET, TAX_RATE_SHEET, WATER_RATE_SHEET, RR_RATE_SHEET].map((s) => [s.path, s]));

const year = (d) => Number(String(d).slice(0, 4));
/** What the rates of a sheet belong to. load → [{ value, label, years: [from, to], main }]; `main` = may be chosen from the years in the file. */
const SCOPES = {
  period: {
    key: 'periodId',
    label: 'कालावधी',
    load: (gpId) => egramApi.master(gpId, 'periods').options().then((l) => l.map((p) => ({ value: p.id, label: p.label, years: [year(p.fromDate), year(p.toDate)], main: p.cause === 'namuna8' }))),
    start: (l) => (l.length === 1 ? l[0] : null),
    title: periodTitle,
    covers: (years, c) => String(c) === String(years),
  },
  year: {
    key: 'financialYearId',
    label: 'आर्थिक वर्ष',
    load: () => financialYearsApi.options().then((l) => l.map((y) => ({ value: y.id, label: y.label, years: [year(y.label), year(y.label) + 1], main: true, current: y.isCurrent }))),
    start: (l) => l.find((y) => y.current),
    covers: ([from, to], [a, b]) => from <= a && b <= to, // a file for 2026-2030 is right for each of its years
    title: ([from, to]) => `आर्थिक वर्ष ${from}-${String(to).slice(-2)}`,
  },
};
const mr = (v) => (typeof v === 'string' ? v : two(v));
const cell = 'border border-slate-300 px-3 py-2';

/** Excel sheet → rates of one कालावधी / आर्थिक वर्ष. The rows are shown first and saved only on the button. `sheet` = one of RATE_SHEETS. */
export default function RateSheetImport({ gp, sheet, onSaved }) {
  const scope = SCOPES[sheet.scope || 'period'];
  const [choices, setChoices] = useState([]);
  const [chosenId, setChosenId] = useState('');
  const [ctx, setCtx] = useState(sheet.load ? null : []); // the master the sheet's names are matched with
  const [file, setFile] = useState(null); // { name, years, rows }
  const [errors, setErrors] = useState({}); // Excel line → reason the server gave
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    scope
      .load(gp.id)
      .then((l) => {
        setChoices(l);
        setChosenId(String(scope.start(l)?.value ?? ''));
      })
      .catch(showApiError);
  }, [gp.id, scope]);
  useEffect(() => {
    sheet.load?.().then(setCtx).catch(showApiError);
  }, [sheet]);

  const chosen = choices.find((c) => String(c.value) === chosenId);
  const sameYears = (c, years) => scope.covers(years, c.years);
  const good = file ? file.rows.filter((r) => !r.error) : [];

  const template = () =>
    exportCells(`${sheet.name} — ${gp.nameMr || gp.nameEn}`, sheet.sample(gp, scope.title(chosen?.years || [2026, 2030]), ctx), { titleRows: 3, widths: sheet.widths }).catch(showApiError);

  const read = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setFile(null);
    setErrors({});
    try {
      const found = sheet.read(await readExcel(f), ctx);
      if (!found) return notifyError('फाईलमध्ये तक्ता सापडला नाही', `${sheet.need} हे रकाने हवेत. "नमुना Excel" डाउनलोड करून त्यात माहिती भरा.`);
      if (!found.rows.length) return notifyError('तक्त्यात एकही दर भरलेला नाही');
      setFile({ name: f.name, ...found });
      const match = found.years && choices.find((c) => c.main && sameYears(c, found.years));
      if (match && !(chosen && sameYears(chosen, found.years))) setChosenId(String(match.value));
    } catch (err) {
      notifyError('फाईल वाचता आली नाही', err.message);
    }
    return undefined;
  };

  const repick = (row, value) => {
    setFile((f) => ({ ...f, rows: f.rows.map((r) => (r === row ? sheet.repick(r, value ? String(value) : '', ctx) : r)) }));
    setErrors((e) => ({ ...e, [row.lineNo]: undefined }));
  };

  const save = async () => {
    setBusy(true);
    try {
      const r = await egramApi.importRows(gp.id, sheet.path, good.map((x) => ({ [scope.key]: chosen.value, ...x.body })));
      const failed = Object.fromEntries(r.errors.flatMap((x) => x.rows.map((i) => [good[i].lineNo, x.message])));
      const left = file.rows.filter((x) => x.error || failed[x.lineNo]);
      setErrors(failed);
      setFile(left.length ? { ...file, rows: left } : null);
      if (r.saved) {
        notifySuccess(`${toMarathiDigits(r.saved)} दर साठवले`);
        onSaved();
      }
      if (left.length) notifyError(`${toMarathiDigits(left.length)} दर साठवले नाहीत`, 'कारण खालील तक्त्यात पहा.');
    } catch (err) {
      notifyError('दर साठवता आले नाहीत', apiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mb-5 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Excel मधून आयात</h2>
          <p className="mt-0.5 text-sm text-slate-500">&quot;{sheet.name}&quot; तक्त्याची Excel फाईल निवडा. साठवण्यापूर्वी माहिती खाली दिसेल. {sheet.note}</p>
        </div>
        <Button variant="secondary" icon={Download} disabled={!ctx} onClick={template}>नमुना Excel</Button>
      </div>
      <div className="mt-4 grid items-start gap-4 sm:grid-cols-2">
        <FormField id="lh-period" label={scope.label} required>
          <Select id="lh-period" options={choices} value={chosenId} isClearable={false} onChange={(v) => setChosenId(v ? String(v) : '')} />
        </FormField>
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium text-slate-700">Excel फाईल</span>
          <input type="file" accept=".xlsx,.xls,.csv" onChange={read} disabled={busy || !ctx} className="block max-w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-200" />
        </label>
      </div>

      {file && (
        <div className="mt-5">
          {file.years && chosen && !sameYears(chosen, file.years) && (
            <p role="alert" className="mb-3 text-sm text-amber-800">
              फाईलमध्ये {scope.label} {toMarathiDigits(file.years.join('-'))} आहे, पण वर {toMarathiDigits(chosen.years.join('-'))} आहे. दर वर निवडलेल्या {scope.label}साठी साठवले जातील.
            </p>
          )}
          {file.rows.some((r) => r.pick) && <p className="mb-3 text-sm text-amber-800">काही नावे यादीतील नावांशी जुळत नाहीत. त्यांच्यासाठी सुचवलेला {sheet.pickLabel} तपासा; चुकीचा असल्यास बदला.</p>}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-center text-sm text-slate-900">
              <caption className="border border-b-0 border-slate-300 bg-sky-50 px-3 py-2 font-semibold">{sheet.caption || sheet.name}</caption>
              <thead className="bg-sky-200">
                <tr>{sheet.heads.map((h) => <th key={h} scope="col" className={`${cell} font-semibold`}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {file.rows.map((r, i) => {
                  const why = r.error || errors[r.lineNo];
                  return (
                    <tr key={r.lineNo}>
                      <td className={cell}>{toMarathiDigits(i + 1)}</td>
                      <td className={cell}>
                        {r.pick === undefined ? r.label : (
                          <div className="text-left">
                            <span className="mb-1 block text-xs text-slate-500">फाईलमधील नाव: {r.name}</span>
                            <Select options={sheet.pickOptions(ctx)} value={r.pick} aria-label={`${sheet.pickLabel} — ${r.name}`} placeholder={`${sheet.pickLabel} निवडा`} onChange={(v) => repick(r, v)} />
                          </div>
                        )}
                        {r.note && <span className="mt-0.5 block text-xs text-amber-800">{r.note}</span>}
                        {why && <span className="mt-0.5 block text-xs text-rose-700">Excel ओळ {toMarathiDigits(r.lineNo)}: {why}</span>}
                      </td>
                      {r.figures.map((v, j) => <td key={j} className={`${cell} tabular-nums`}>{Number.isNaN(v) ? '?' : mr(v)}</td>)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button icon={Upload} loading={busy} disabled={!chosen || !good.length} onClick={save}>{toMarathiDigits(good.length)} दर साठवा</Button>
            <Button variant="secondary" disabled={busy} onClick={() => setFile(null)}>रद्द करा</Button>
            <span className="text-sm text-slate-500">{chosen ? file.name : `आधी ${scope.label} निवडा`}{file.skipped > 0 && ` · दर रिकामा असलेल्या ${toMarathiDigits(file.skipped)} ओळी वगळल्या`}</span>
          </div>
        </div>
      )}
    </Card>
  );
}
