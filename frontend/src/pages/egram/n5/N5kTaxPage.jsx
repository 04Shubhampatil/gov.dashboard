import { useMemo, useState } from 'react';
import { useGp, gpPath } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Card, FormField, Input } from '../../../components/ui';
import { showApiError } from '../../../utils/notify';
import { rs, dmy } from '../../../utils/egramPrint';
import { FilterCard, ReportActions, ReportBody, num, td, today } from './shared';

const HEADS = [
  ['building', 'घरपट्टी'],
  ['light', 'वीज कर'],
  ['health', 'आरोग्य कर'],
  ['water', 'सामान्य पाणीपट्टी'],
  ['open_land', 'खुली जागा कर'],
];
const HEADERS = ['दिनांक', 'पावती क्र.', 'मालमत्ता क्र.', 'कर देणाऱ्याचे नाव', ...HEADS.flatMap(([, l]) => [`${l} मागील`, `${l} चालू`]), 'सूट', 'दंड', 'नोटिस फी', 'एकूण वसुल'];

/** रोकड वही ५ क — tax collection (नमुना १० receipts) head by head, arrears and current. */
function Screen() {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n5(gp.id), [gp.id]);
  const [f, setF] = useState({ from: today(), to: today() });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const run = async () => {
    setLoading(true);
    try {
      setData(await api.taxRegister({ from: f.from, to: f.to }));
    } catch (err) {
      showApiError(err);
    } finally {
      setLoading(false);
    }
  };
  const title = `रोकड वही ५ क (कर वसुली) ${dmy(f.from)} ते ${dmy(f.to)} — ${gpPath(gp)}`;
  const line = (r) => [...HEADS.flatMap(([k]) => [r.heads[k].old, r.heads[k].current]), r.discount, r.penalty, r.noticeFee, r.amount];
  const flat = () => data.rows.map((r) => [dmy(r.date), r.ref, r.propertyNo, r.payer, ...line(r)]);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const t = data?.totals;
  const totalLine = t && [...HEADS.flatMap(([k]) => [t[k].old, t[k].current]), t.discount, t.penalty, t.noticeFee, t.amount];

  return (
    <>
      <PageHeader title="रोकड वही" subtitle="नमुना क्रमांक ५ क — कर वसुली (नमुना १० पावत्या)" actions={<ReportActions show={data?.rows?.length > 0} title={title} headers={HEADERS} rows={flat} />} />
      <FilterCard onRun={run} loading={loading} disabled={!f.from || !f.to || f.from > f.to}>
        <FormField id="n5t-from" label="दिनांक पासून" required><Input id="n5t-from" type="date" value={f.from} max={today()} onChange={set('from')} /></FormField>
        <FormField id="n5t-to" label="दिनांक पर्यंत" required><Input id="n5t-to" type="date" value={f.to} min={f.from} max={today()} onChange={set('to')} /></FormField>
      </FilterCard>
      <ReportBody loading={loading} data={data} empty={data && data.rows.length === 0}>
        {data && (
          <Card className="overflow-hidden">
            <div className="flex flex-wrap gap-x-6 gap-y-1 border-b border-slate-200 px-5 py-3 text-sm text-slate-600">
              <span>पावत्या <b className="text-slate-900">{data.rows.length}</b></span>
              <span>सूट <b className="text-slate-900">{rs(t.discount)}</b></span>
              <span>दंड <b className="text-slate-900">{rs(t.penalty)}</b></span>
              <span>एकूण वसुल <b className="text-emerald-700">{rs(t.amount)}</b></span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1500px] text-sm">
                <caption className="sr-only">{title}</caption>
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th rowSpan={2} className="px-3 py-2 font-medium">दिनांक</th>
                    <th rowSpan={2} className="px-3 py-2 font-medium">पावती क्र.</th>
                    <th rowSpan={2} className="px-3 py-2 font-medium">मालमत्ता क्र.</th>
                    <th rowSpan={2} className="px-3 py-2 font-medium">कर देणाऱ्याचे नाव</th>
                    {HEADS.map(([k, l]) => <th key={k} colSpan={2} className="border-l border-slate-200 px-3 py-1.5 text-center font-medium">{l}</th>)}
                    <th rowSpan={2} className="border-l border-slate-200 px-3 py-2 text-right font-medium">सूट</th>
                    <th rowSpan={2} className="px-3 py-2 text-right font-medium">दंड</th>
                    <th rowSpan={2} className="px-3 py-2 text-right font-medium">नोटिस फी</th>
                    <th rowSpan={2} className="px-3 py-2 text-right font-medium">एकूण वसुल</th>
                  </tr>
                  <tr>{HEADS.flatMap(([k]) => [<th key={`${k}o`} className="border-l border-slate-200 px-3 py-1.5 text-right font-normal">मागील</th>, <th key={`${k}c`} className="px-3 py-1.5 text-right font-normal">चालू</th>])}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.rows.map((r, i) => (
                    <tr key={`${r.ref}-${i}`}>
                      <td className={td}>{dmy(r.date)}</td>
                      <td className={`${td} font-medium text-slate-900`}>{r.ref}</td>
                      <td className={td}>{r.propertyNo}</td>
                      <td className={td}>{r.payer}</td>
                      {line(r).map((v, k) => <td key={k} className={`${num} ${k === line(r).length - 1 ? 'font-semibold text-slate-900' : ''}`}>{v ? rs(v) : ''}</td>)}
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-semibold text-slate-900">
                  <tr>
                    <td colSpan={4} className="px-3 py-2.5">एकूण</td>
                    {totalLine.map((v, k) => <td key={k} className={num}>{rs(v)}</td>)}
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>
        )}
      </ReportBody>
    </>
  );
}

export default function N5kTaxPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
