import { useCallback, useEffect, useRef, useState } from 'react';
import { FileDown } from 'lucide-react';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import DataTable from '../../../components/DataTable';
import RequireGp from '../../../components/egram/RequireGp';
import { Button, Select } from '../../../components/ui';
import { downloadNamuna8 } from '../../../utils/n8Print';
import { notifyError, notifySuccess, showApiError } from '../../../utils/notify';
import { rupee, sqft } from '../PropertiesPage';

const byText = (a, b) => String(a ?? '').localeCompare(String(b ?? ''), 'mr', { numeric: true });

/** असेसमेंट रजिस्टर (वैयक्तिक) — every property of the village, each with its own नमुना ८ PDF. */
function Screen() {
  const { gp } = useGp();
  const [periods, setPeriods] = useState([]);
  const [periodId, setPeriodId] = useState('');
  const [busy, setBusy] = useState(null);
  const cache = useRef({});

  useEffect(() => {
    egramApi.properties(gp.id).options().then((o) => setPeriods(o.periods)).catch(showApiError);
  }, [gp.id]);

  // The register comes whole, so search, sorting and paging happen here. Asking the same thing twice = the refresh button.
  const fetcher = useCallback(
    async ({ page = 1, limit = 10, search = '', sort, order, periodId: pid }) => {
      const asked = JSON.stringify([page, limit, search, sort, order, pid]);
      const c = cache.current;
      if (c.gpId !== gp.id || c.pid !== pid || c.asked === asked) Object.assign(c, { gpId: gp.id, pid, rows: egramApi.assessmentRegister(gp.id, { periodId: pid }).then((d) => d.rows) });
      c.asked = asked;
      let rows;
      try {
        rows = await c.rows;
      } catch (err) {
        c.gpId = null; // a failed answer is not kept
        throw err;
      }
      const total = rows.length;
      const q = search.toLowerCase();
      if (q) rows = rows.filter((r) => [r.propertyNo, r.owner, r.occupant, r.spouse, r.gatNo, r.citySurveyNo, r.ward, r.road].some((x) => String(x ?? '').toLowerCase().includes(q)));
      if (sort) rows = [...rows].sort((a, b) => (typeof a[sort] === 'number' ? a[sort] - b[sort] : byText(a[sort], b[sort])) * (order === 'desc' ? -1 : 1));
      return { data: rows.slice((page - 1) * limit, page * limit), meta: { total, filtered: rows.length } };
    },
    [gp.id],
  );

  const download = async (r) => {
    setBusy(r.id);
    try {
      await downloadNamuna8(await egramApi.assessmentRegister(gp.id, { propertyId: r.id }));
      notifySuccess(`मालमत्ता क्र. ${r.propertyNo} ची PDF डाउनलोड झाली`);
    } catch (err) {
      if (err.response || err.code) showApiError(err, 'PDF तयार करता आली नाही');
      else notifyError('PDF तयार करता आली नाही', 'पुन्हा प्रयत्न करा');
    } finally {
      setBusy(null);
    }
  };

  const columns = [
    { header: 'अ.क्रं.', serial: true, className: 'w-16' },
    { header: 'मालमत्ता क्र.', key: 'propertyNo', sortKey: 'propertyNo', render: (r) => <span className="font-semibold text-slate-900">{r.propertyNo}</span> },
    { header: 'मालकाचे नाव', key: 'owner', sortKey: 'owner', render: (r) => <span className="font-medium text-slate-900">{r.owner}</span> },
    { header: 'भोगवटादार', key: 'occupant', sortKey: 'occupant' },
    { header: 'वॉर्ड', key: 'ward', sortKey: 'ward' },
    { header: 'रस्ता', key: 'road', sortKey: 'road' },
    { header: 'क्षेत्रफळ', key: 'areaSqft', sortKey: 'areaSqft', align: 'right', render: (r) => sqft(r.areaSqft), excel: (r) => r.areaSqft },
    { header: 'एकूण कर', key: 'totalTax', sortKey: 'totalTax', align: 'right', render: (r) => <span className="font-semibold tabular-nums">{rupee(r.totalTax)}</span>, excel: (r) => r.totalTax },
    {
      header: 'नमुना ८',
      export: false,
      align: 'right',
      render: (r) => (
        <Button variant="secondary" size="sm" icon={FileDown} loading={busy === r.id} disabled={busy !== null} onClick={() => download(r)} aria-label={`मालमत्ता क्र. ${r.propertyNo} — PDF डाउनलोड`}>
          PDF डाउनलोड
        </Button>
      ),
    },
  ];

  return (
    <>
      <PageHeader title="असेसमेंट रजिस्टर (वैयक्तिक)" subtitle="नमुना क्रमांक ८ — मालमत्ता कर आकारणी" description="प्रत्येक मालमत्ता धारकाचा नमुना ८ उतारा त्याच्या ओळीतील बटणाने डाउनलोड करा." />
      <DataTable
        columns={columns}
        fetcher={fetcher}
        params={{ periodId }}
        excelName={`असेसमेंट रजिस्टर वैयक्तिक — ${gp.nameMr || gp.nameEn}`}
        caption="असेसमेंट रजिस्टर (वैयक्तिक)"
        searchPlaceholder="मालमत्ता क्र., मालकाचे नाव, गट क्र.…"
        emptyTitle="अजून एकही मालमत्ता नोंदवलेली नाही"
        emptyDescription="मालमत्ता नोंदवून सक्रिय केल्यावर ती येथे दिसेल."
        filters={<Select className="w-full sm:w-56" aria-label="कालावधी" placeholder="सर्व कालावधी" options={periods} value={periodId} onChange={(v) => setPeriodId(v ? String(v) : '')} />}
      />
    </>
  );
}

export default function PersonalRegisterPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
