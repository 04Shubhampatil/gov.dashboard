import { useMemo, useState } from 'react';
import { useGp, gpPath } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Badge, Card, FormField, Input, Select } from '../../../components/ui';
import { showApiError } from '../../../utils/notify';
import { rs, dmy } from '../../../utils/egramPrint';
import { FilterCard, ReportActions, ReportBody, num, td, th, today, useFunds } from './shared';

const HEADERS = ['अ.क्र.', 'जमा केल्याचा दिनांक', 'पावती क्र.', 'कोणाकडून मिळाली ते', 'जमा रकमे संबंधीचा तपशील', 'रोख रक्कम', 'धनादेश / बँक', 'धनादेश बँकेत जमा केल्याचा किंवा रोख रक्कम जमा केल्याचा दिनांक', 'धनादेश वटविल्याचा दिनांक'];

/** रोकड वही ५ क (दैनंदिन) — receipts of a period, cash against cheque, with deposit and clearance dates. */
function Screen() {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n5(gp.id), [gp.id]);
  const funds = useFunds();
  const [f, setF] = useState({ fundId: '', from: today(), to: today() });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  const run = async () => {
    setLoading(true);
    try {
      setData(await api.receiptsRegister({ fundId: f.fundId, from: f.from, to: f.to }));
    } catch (err) {
      showApiError(err);
    } finally {
      setLoading(false);
    }
  };
  const fund = funds.find((x) => String(x.value) === f.fundId)?.label || '';
  const title = `रोकड वही ५ क (दैनंदिन) ${dmy(f.from)} ते ${dmy(f.to)} — ${fund} — ${gpPath(gp)}`;
  const flat = () => data.rows.map((r, i) => [i + 1, dmy(r.date), r.ref, r.party || '', `${r.label}${r.detail ? ' — ' + r.detail : ''}`, r.cash || '', r.cheque || '', dmy(r.depositedOn), r.clearedOn ? dmy(r.clearedOn) : r.chequeStatus || '']);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));

  return (
    <>
      <PageHeader title="रोकड वही (दैनंदिन)" subtitle="नमुना क्रमांक ५ क — अहवाल" actions={<ReportActions show={data?.rows?.length > 0} title={title} headers={HEADERS} rows={flat} />} />
      <FilterCard onRun={run} loading={loading} disabled={!f.fundId || !f.from || !f.to || f.from > f.to}>
        <FormField id="n5k-fund" label="योजनेचे (फंडाचे) नाव" required><Select id="n5k-fund" options={funds} value={f.fundId} onChange={(v) => setF((s) => ({ ...s, fundId: v ? String(v) : '' }))} /></FormField>
        <FormField id="n5k-from" label="दिनांक पासून" required><Input id="n5k-from" type="date" value={f.from} max={today()} onChange={set('from')} /></FormField>
        <FormField id="n5k-to" label="दिनांक पर्यंत" required><Input id="n5k-to" type="date" value={f.to} min={f.from} max={today()} onChange={set('to')} /></FormField>
      </FilterCard>
      <ReportBody loading={loading} data={data} empty={data && data.rows.length === 0}>
        {data && (
          <Card className="overflow-hidden">
            <div className="flex flex-wrap gap-x-6 gap-y-1 border-b border-slate-200 px-5 py-3 text-sm text-slate-600">
              <span>रोख <b className="text-slate-900">{rs(data.totals.cash)}</b></span>
              <span>धनादेश / बँक <b className="text-slate-900">{rs(data.totals.cheque)}</b></span>
              <span>एकूण जमा <b className="text-emerald-700">{rs(data.totals.total)}</b></span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-sm">
                <caption className="sr-only">{title}</caption>
                <thead className="bg-slate-50 text-left text-xs text-slate-500">
                  <tr>{HEADERS.map((h, i) => <th key={h} className={th(i === 5 || i === 6)}>{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.rows.map((r, i) => (
                    <tr key={`${r.ref}-${i}`}>
                      <td className={`${td} text-slate-500`}>{i + 1}</td>
                      <td className={td}>{dmy(r.date)}</td>
                      <td className={`${td} font-medium text-slate-900`}>{r.ref}</td>
                      <td className={td}>{r.party || '—'}</td>
                      <td className={`${td} text-slate-600`}>{r.label}{r.detail ? ` — ${r.detail}` : ''}{r.chequeNo ? <span className="ml-1 text-xs text-slate-500">(चेक {r.chequeNo}{r.bank ? `, ${r.bank}` : ''})</span> : null}</td>
                      <td className={num}>{r.cash ? rs(r.cash) : ''}</td>
                      <td className={num}>{r.cheque ? rs(r.cheque) : ''}</td>
                      <td className={td}>{dmy(r.depositedOn)}</td>
                      <td className={td}>{r.clearedOn ? dmy(r.clearedOn) : r.chequeStatus ? <Badge tone={r.chequeStatus === 'न वटलेला' ? 'danger' : 'warning'}>{r.chequeStatus}</Badge> : r.cheque ? '—' : ''}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-semibold text-slate-900">
                  <tr>
                    <td colSpan={5} className="px-3 py-2.5">एकूण</td>
                    <td className={num}>{rs(data.totals.cash)}</td>
                    <td className={num}>{rs(data.totals.cheque)}</td>
                    <td colSpan={2} className="px-3 py-2.5">एकूण {rs(data.totals.total)}</td>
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

export default function N5kReceiptsPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
