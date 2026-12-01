import { useEffect, useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Button, Card, FormField, Input, Select, Tabs } from '../../../components/ui';
import { notifyError, showApiError } from '../../../utils/notify';
import { billHtml, printDocument, useFinancialYears } from '../../../utils/egramPrint';

const MODES = [
  { key: 'all', label: 'संपूर्ण बिल' },
  { key: 'property', label: 'वैयक्तिक बिल' },
  { key: 'ward', label: 'वॉर्ड नुसार' },
  { key: 'road', label: 'रस्त्या नुसार' },
];
const today = () => new Date().toISOString().slice(0, 10);

/** कर मागणी बिल (नमुना ९ क, कलम १२९/१) — one printed bill per property with an outstanding amount. */
function Screen() {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n9(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [mode, setMode] = useState('all');
  const [opts, setOpts] = useState({ wards: [], roads: [] });
  const [props, setProps] = useState([]);
  const [f, setF] = useState({ financialYearId: '', wardId: '', roadId: '', propertyId: '', date: today() });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const cur = years.find((y) => y.isCurrent) || years[0];
    if (cur && !f.financialYearId) setF((x) => ({ ...x, financialYearId: String(cur.value) }));
  }, [years, f.financialYearId]);
  useEffect(() => {
    egramApi.properties(gp.id).options().then(setOpts).catch(() => {});
  }, [gp.id]);
  useEffect(() => {
    if (!f.financialYearId) return;
    api
      .register({ financialYearId: f.financialYearId })
      .then((d) => setProps(d.rows.map((r) => ({ value: r.propertyId, label: `${r.propertyNo} · ${r.owner}` }))))
      .catch(() => setProps([]));
  }, [api, f.financialYearId]);

  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v ? String(v) : '' }));
  const need = (mode === 'ward' && !f.wardId) || (mode === 'road' && !f.roadId) || (mode === 'property' && !f.propertyId) || !f.date;

  const print = async () => {
    setBusy(true);
    try {
      const d = await api.bills({
        financialYearId: f.financialYearId,
        wardId: mode === 'ward' ? f.wardId : undefined,
        roadId: mode === 'road' ? f.roadId : undefined,
        propertyId: mode === 'property' ? f.propertyId : undefined,
      });
      const rows = d.rows.filter((r) => r.pending > 0);
      if (!rows.length) {
        notifyError('बिल नाही', 'या निवडीमध्ये कोणत्याही मालमत्तेवर कर बाकी नाही.');
        return;
      }
      printDocument('कर मागणी बिल', rows.map((r) => billHtml(gp, r, f.date)).join(''));
    } catch (err) {
      showApiError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="कर मागणी बिल" subtitle="नमुना ९ क — कलम १२९ (१)" description="बाकी असलेल्या प्रत्येक मालमत्तेसाठी एक बिल छापले जाते" />
      <Card className="p-5">
        <Tabs tabs={MODES} value={mode} onChange={setMode} className="mb-5" />
        <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <FormField id="b-fy" label="आर्थिक वर्ष" required>
            <Select id="b-fy" options={years} value={f.financialYearId} isClearable={false} onChange={set('financialYearId')} />
          </FormField>
          <FormField id="b-date" label="बिल दिनांक" required>
            <Input id="b-date" type="date" value={f.date} onChange={(e) => setF((x) => ({ ...x, date: e.target.value }))} />
          </FormField>
          {mode === 'property' && (
            <FormField id="b-prop" label="मालमत्ता" required>
              <Select id="b-prop" options={props} value={f.propertyId} onChange={set('propertyId')} />
            </FormField>
          )}
          {mode === 'ward' && (
            <FormField id="b-ward" label="वॉर्ड" required>
              <Select id="b-ward" options={opts.wards} value={f.wardId} onChange={set('wardId')} />
            </FormField>
          )}
          {mode === 'road' && (
            <FormField id="b-road" label="रस्ता" required>
              <Select id="b-road" options={opts.roads} value={f.roadId} onChange={set('roadId')} />
            </FormField>
          )}
          <Button icon={Printer} loading={busy} disabled={need} onClick={print}>बिल छापा</Button>
        </div>
        <p className="mt-4 text-xs text-slate-500">टीप: नमुना ९ मधील मागणी पूर्ण तयार केल्यानंतरच बिल छापावे. बिलावर उरलेली (बाकी) रक्कम दिसते.</p>
      </Card>
    </>
  );
}

export default function BillsPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
