import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, Printer, Search } from 'lucide-react';
import { useGp, gpPath } from '../../context/GpContext';
import { egramApi } from '../../api/egram';
import PageHeader from '../../components/layout/PageHeader';
import RequireGp from '../../components/egram/RequireGp';
import { Button, Card, EmptyState, FormField, Select, Skeleton, Tabs } from '../../components/ui';
import { exportExcel } from '../../utils/excel';
import { printNamuna8 } from '../../utils/n8Print';
import { showApiError } from '../../utils/notify';
import { rupee } from './PropertiesPage';

const MODES = [
  { key: 'all', label: 'संपूर्ण अहवाल' },
  { key: 'ward', label: 'वॉर्ड नुसार अहवाल' },
  { key: 'road', label: 'रस्त्यानुसार अहवाल' },
];

const HEADERS = ['अ.क्रं.', 'मालमत्ता क्र.', 'वॉर्ड', 'रस्ता', 'धारकाचे नाव', 'भोगवटादार', 'मालमत्तेचे वर्णन', 'क्षेत्रफळ (चौ.फू.)', 'भांडवली मूल्य', 'कराचा दर (‰)', 'इमारत कर', 'खुली जागा कर', 'दिवाबत्ती', 'आरोग्य', 'पाणीपट्टी', 'सूट', 'एकूण कर', 'शेरा'];
const toCells = (r) => [r.srNo, r.propertyNo, r.ward, r.road, r.owner, r.occupant, r.description.join('; '), r.areaSqft, r.valuation, r.taxRates.join(', '), r.buildingTax, r.openLandTax, r.lightTax, r.healthTax, r.waterTax, r.exemption, r.totalTax, r.remarks || ''];

function Screen() {
  const { gp } = useGp();
  const [mode, setMode] = useState('all');
  const [opts, setOpts] = useState({ periods: [], wards: [], roads: [] });
  const [f, setF] = useState({ periodId: '', wardId: '', roadId: '' });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const reqId = useRef(0);

  useEffect(() => {
    egramApi
      .properties(gp.id)
      .options()
      .then(setOpts)
      .catch(showApiError);
  }, [gp.id]);

  // The whole village is shown at once; every filter change loads the list again (only the latest answer is used).
  const wardId = mode === 'ward' ? f.wardId : '';
  const roadId = mode === 'road' ? f.roadId : '';
  const run = useCallback(async () => {
    const my = ++reqId.current;
    setLoading(true);
    try {
      const d = await egramApi.assessmentRegister(gp.id, { periodId: f.periodId || undefined, wardId: wardId || undefined, roadId: roadId || undefined });
      if (my === reqId.current) setData(d);
    } catch (err) {
      if (my !== reqId.current) return;
      setData(null);
      showApiError(err);
    } finally {
      if (my === reqId.current) setLoading(false);
    }
  }, [gp.id, f.periodId, wardId, roadId]);
  useEffect(() => {
    run();
  }, [run]);

  const extra = useMemo(
    () => (mode === 'ward' ? opts.wards.find((w) => String(w.value) === f.wardId)?.label : mode === 'road' ? opts.roads.find((r) => String(r.value) === f.roadId)?.label : null),
    [mode, f, opts],
  );
  const title = `नमुना ८ असेसमेंट रजिस्टर — ${gpPath(gp)}${extra ? ` — ${extra}` : ''}`;

  const totalsRow = data && ['', '', '', '', 'एकूण', '', '', data.totals.areaSqft, data.totals.valuation, '', data.totals.buildingTax, data.totals.openLandTax, data.totals.lightTax, data.totals.healthTax, data.totals.waterTax, data.totals.exemption, data.totals.totalTax, ''];
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v ? String(v) : '' }));

  return (
    <>
      <PageHeader
        title="असेसमेंट रजिस्टर"
        subtitle="नमुना क्रमांक ८ — मालमत्ता कर आकारणी"
        description='एका मालमत्तेचा उतारा "असेसमेंट रजिस्टर (वैयक्तिक)" मध्ये काढता येतो'
        actions={
          data?.rows?.length > 0 && (
            <>
              <Button variant="secondary" icon={FileSpreadsheet} onClick={() => exportExcel('असेसमेंट रजिस्टर', HEADERS, [...data.rows.map(toCells), totalsRow])}>Excel</Button>
              <Button variant="secondary" icon={Printer} onClick={() => { try { printNamuna8(title, data, extra); } catch (e) { showApiError(e); } }}>प्रिंट / PDF</Button>
            </>
          )
        }
      />

      <Card className="mb-5 p-5">
        <Tabs tabs={MODES} value={mode} onChange={setMode} className="mb-5" />
        <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <FormField id="ar-period" label="कालावधी">
            <Select id="ar-period" options={opts.periods} value={f.periodId} onChange={set('periodId')} placeholder="सर्व कालावधी" />
          </FormField>
          {mode === 'ward' && (
            <FormField id="ar-ward" label="वॉर्ड क्रं.">
              <Select id="ar-ward" options={opts.wards} value={f.wardId} onChange={set('wardId')} placeholder="सर्व वॉर्ड" />
            </FormField>
          )}
          {mode === 'road' && (
            <FormField id="ar-road" label="रस्त्याचे नाव">
              <Select id="ar-road" options={opts.roads} value={f.roadId} onChange={set('roadId')} placeholder="सर्व रस्ते" />
            </FormField>
          )}
          <Button icon={Search} onClick={run} loading={loading} className="w-full sm:w-auto">
            रिपोर्ट
          </Button>
        </div>
      </Card>

      {loading && !data ? (
        <Skeleton className="h-64 w-full" />
      ) : !data ? (
        <EmptyState icon={Search} title="माहिती मिळाली नाही" description="'रिपोर्ट' दाबून पुन्हा प्रयत्न करा." />
      ) : data.rows.length === 0 ? (
        <EmptyState title="या निवडीसाठी एकही मालमत्ता नाही" description="वेगळा कालावधी / वॉर्ड / रस्ता निवडून पहा." />
      ) : (
        <Card className={`overflow-hidden ${loading ? 'opacity-60' : ''}`}>
          <div className="border-b border-slate-200 px-5 py-3 text-sm text-slate-600">
            <b className="text-slate-900">{title}</b> · {data.rows.length} मालमत्ता
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1200px] text-sm">
              <caption className="sr-only">{title}</caption>
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  {['अ.क्रं.', 'मालमत्ता क्र.', 'वॉर्ड / रस्ता', 'धारक / भोगवटादार', 'मालमत्तेचे वर्णन', 'क्षेत्रफळ', 'भांडवली मूल्य', 'कर दर', 'इमारत कर', 'दिवाबत्ती', 'आरोग्य', 'पाणीपट्टी', 'सूट', 'एकूण कर'].map((h, i) => (
                    <th key={h} scope="col" className={`px-3 py-2.5 font-medium ${i >= 5 ? 'text-right' : ''}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className="px-3 py-2.5 text-slate-500">{r.srNo}</td>
                    <td className="px-3 py-2.5 font-semibold text-slate-900">{r.propertyNo}</td>
                    <td className="px-3 py-2.5">{r.ward}<span className="block text-xs text-slate-500">{r.road}</span></td>
                    <td className="px-3 py-2.5"><span className="font-medium text-slate-900">{r.owner}</span><span className="block text-xs text-slate-500">{r.occupant}</span></td>
                    <td className="px-3 py-2.5 text-xs leading-5 text-slate-600">{r.description.map((d) => <span key={d} className="block">{d}</span>)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{r.areaSqft}<span className="block text-xs text-slate-500">{r.areaSqm} चौ.मी.</span></td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{rupee(r.valuation)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{r.taxRates.join(', ')}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{rupee(r.buildingTax + r.openLandTax)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{rupee(r.lightTax)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{rupee(r.healthTax)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{rupee(r.waterTax)}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">{r.exemption ? `−${rupee(r.exemption)}` : '—'}</td>
                    <td className="px-3 py-2.5 text-right font-semibold text-slate-900 tabular-nums">{rupee(r.totalTax)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-900">
                <tr>
                  <td className="px-3 py-3" colSpan={5}>एकूण</td>
                  <td className="px-3 py-3 text-right tabular-nums">{data.totals.areaSqft}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{rupee(data.totals.valuation)}</td>
                  <td />
                  <td className="px-3 py-3 text-right tabular-nums">{rupee(data.totals.buildingTax + data.totals.openLandTax)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{rupee(data.totals.lightTax)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{rupee(data.totals.healthTax)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{rupee(data.totals.waterTax)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{data.totals.exemption ? `−${rupee(data.totals.exemption)}` : '—'}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{rupee(data.totals.totalTax)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}

export default function AssessmentRegisterPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
