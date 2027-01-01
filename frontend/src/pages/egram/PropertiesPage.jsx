import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FileSpreadsheet, Plus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useGp } from '../../context/GpContext';
import { egramApi } from '../../api/egram';
import PageHeader from '../../components/layout/PageHeader';
import DataTable from '../../components/DataTable';
import RowActions from '../../components/RowActions';
import DetailList from '../../components/DetailList';
import RequireGp from '../../components/egram/RequireGp';
import PendingAppBar from '../../components/egram/PendingAppBar';
import PropertySheetImport from '../../components/egram/PropertySheetImport';
import { Badge, Button, Drawer, Select, StatusBadge } from '../../components/ui';
import useCrud from '../../utils/useCrud';
import { showApiError } from '../../utils/notify';

export const MODULE = 'legacy-44';
export const rupee = (v) => (v === null || v === undefined ? '—' : `₹${Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
export const sqft = (v) => (v === null || v === undefined ? '—' : `${Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })} चौ.फू.`);

/** Floors table + tax totals of one property (used in the view drawer). */
export function PropertySummary({ p }) {
  const t = p.totals || {};
  return (
    <div className="flex flex-col gap-6">
      <DetailList
        items={[
          { label: 'मालमत्ता क्रमांक', value: p.propertyNo },
          { label: 'कालावधी', value: p.period },
          { label: 'वॉर्ड', value: p.ward },
          { label: 'रस्ता', value: p.road },
          { label: 'मालमत्ता धारक', value: p.owner },
          { label: 'भोगवटादार', value: p.occupant },
          { label: 'पत्नी / वारस', value: p.spouse || '—' },
          { label: 'सिटी सर्वे / गट क्र.', value: [p.citySurveyNo, p.gatNo].filter(Boolean).join(' / ') || '—' },
          { label: 'चतु:सीमा', value: ['पूर्व', 'पश्चिम', 'दक्षिण', 'उत्तर'].map((d, i) => `${d}: ${[p.boundaryEast, p.boundaryWest, p.boundarySouth, p.boundaryNorth][i] || '—'}`).join(' · ') },
          { label: 'शेरा / बोजा', value: p.remarks || '—' },
        ]}
      />
      <div>
        <h3 className="mb-2 text-sm font-semibold text-slate-900">मजले / जागा</h3>
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">मजला</th>
                <th className="px-3 py-2 font-medium">मिळकत</th>
                <th className="px-3 py-2 text-right font-medium">क्षेत्रफळ</th>
                <th className="px-3 py-2 text-right font-medium">भांडवली मूल्य</th>
                <th className="px-3 py-2 text-right font-medium">कर</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {p.floors.map((f) => (
                <tr key={f.id}>
                  <td className="px-3 py-2">{f.floorLabel?.split(' / ')[0]}</td>
                  <td className="px-3 py-2">{f.milkatType}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{sqft(f.areaSqft)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{rupee(f.valuation)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{rupee(f.tax)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <DetailList
        items={[
          { label: 'इमारत कर', value: rupee(t.buildingTax) },
          { label: 'पडसर / खुली जागा कर', value: rupee(t.openLandTax) },
          { label: 'दिवाबत्ती कर', value: rupee(t.lightTax) },
          { label: 'आरोग्य कर', value: rupee(t.healthTax) },
          { label: 'पाणीपट्टी', value: rupee(t.waterTax) },
          { label: 'सूट (−)', value: rupee(t.exemptionAmount) },
          { label: 'एकूण कर', value: <span className="text-base font-semibold text-slate-900">{rupee(t.totalTax)}</span> },
        ]}
      />
    </div>
  );
}

function Screen() {
  const { can } = useAuth();
  const { gp } = useGp();
  const navigate = useNavigate();
  const api = useMemo(() => egramApi.properties(gp.id), [gp.id]);
  const crud = useCrud(api, (r) => `मालमत्ता क्र. ${r.propertyNo}`);
  const [opts, setOpts] = useState({ wards: [], roads: [], milkatTypes: [] });
  const [f, setF] = useState({ wardId: '', roadId: '', milkatTypeId: '' });
  const [viewing, setViewing] = useState(null);
  const [onlyPending, setOnlyPending] = useState(false);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    api.options().then(setOpts).catch(showApiError);
  }, [api]);

  const openView = async (row) => {
    try {
      setViewing(await api.get(row.id));
    } catch (err) {
      showApiError(err);
    }
  };
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v ? String(v) : '' }));

  const columns = [
    { header: 'अ.क्रं.', serial: true, sortKey: 'id', className: 'w-16' },
    { header: 'मालमत्ता क्र.', key: 'propertyNo', sortKey: 'propertyNo', render: (r) => <span className="font-semibold text-slate-900">{r.propertyNo}</span> },
    { header: 'वॉर्ड', key: 'ward', sortKey: 'ward' },
    { header: 'मालकाचे नाव', key: 'owner', sortKey: 'owner', render: (r) => <span className="font-medium text-slate-900">{r.owner}</span> },
    { header: 'भोगवटादार', key: 'occupant' },
    { header: 'मजले', key: 'floorCount', align: 'center', render: (r) => <Badge>{r.floorCount}</Badge> },
    { header: 'क्षेत्रफळ', key: 'totalAreaSqft', sortKey: 'totalAreaSqft', align: 'right', render: (r) => sqft(r.totalAreaSqft) },
    { header: 'एकूण कर', key: 'totalTax', sortKey: 'totalTax', align: 'right', render: (r) => <span className="font-semibold tabular-nums">{rupee(r.totalTax)}</span>, excel: (r) => r.totalTax },
    { header: 'स्थिती', key: 'isActive', render: (r) => <StatusBadge active={r.isActive} pending={r.pending} />, excel: (r) => (r.isActive ? 'सक्रिय' : r.pending ? 'मंजुरी बाकी (ॲप)' : 'निष्क्रिय') },
    {
      header: 'कृती',
      export: false,
      align: 'right',
      render: (r) => <RowActions module={MODULE} row={r} onView={openView} onEdit={(row) => navigate(`/gp/n8/properties/${row.id}/edit`)} onToggle={crud.toggle} onDelete={crud.remove} />,
    },
  ];

  const addBtn = can(MODULE, 'create') && (
    <Button icon={Plus} onClick={() => navigate('/gp/n8/properties/new')}>
      नवीन मालमत्ता जोडा
    </Button>
  );

  return (
    <>
      <PageHeader title="मालमत्ता नोंदणी व कर आकारणी" subtitle="नमुना क्रमांक ८" description="मालमत्ता, मजले व त्यावरील कर (एकत्रित प्रणाली)" actions={addBtn && <>{!importing && <Button variant="secondary" icon={FileSpreadsheet} onClick={() => setImporting(true)}>Excel आयात</Button>}{addBtn}</>} />
      {importing && <PropertySheetImport gp={gp} options={opts} onSaved={crud.reload} onClose={() => setImporting(false)} />}
      <PendingAppBar api={api} reloadKey={crud.reloadKey} only={onlyPending} setOnly={setOnlyPending} onNew={crud.reload} />
      <DataTable
        columns={columns}
        fetcher={api.list}
        params={onlyPending ? { ...f, status: 'pending' } : f}
        reloadKey={crud.reloadKey}
        excelName={`नमुना ८ मालमत्ता — ${gp.nameMr || gp.nameEn}`}
        caption="Property register"
        searchPlaceholder="मालमत्ता क्र., मालकाचे नाव, गट क्र.…"
        emptyTitle="अजून एकही मालमत्ता नोंदवलेली नाही"
        emptyDescription="नवीन मालमत्ता जोडून नमुना ८ ची नोंद सुरू करा."
        emptyAction={addBtn}
        filters={
          <>
            <Select className="w-full sm:w-48" aria-label="वॉर्ड" placeholder="सर्व वॉर्ड" options={opts.wards} value={f.wardId} onChange={set('wardId')} />
            <Select className="w-full sm:w-48" aria-label="रस्ता" placeholder="सर्व रस्ते" options={opts.roads} value={f.roadId} onChange={set('roadId')} />
            <Select className="w-full sm:w-56" aria-label="मिळकत प्रकार" placeholder="सर्व प्रकार" options={opts.milkatTypes} value={f.milkatTypeId} onChange={set('milkatTypeId')} />
          </>
        }
      />
      <Drawer
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing ? `मालमत्ता क्र. ${viewing.propertyNo}` : ''}
        description={viewing ? `${viewing.owner} · ${viewing.ward}` : ''}
        width="max-w-2xl"
        footer={
          viewing &&
          can(MODULE, 'edit') && (
            <Link to={`/gp/n8/properties/${viewing.id}/edit`} className="inline-flex h-10 items-center rounded-lg bg-ad-primary px-4 text-sm font-semibold text-white hover:bg-blue-700">
              बदल करा
            </Link>
          )
        }
      >
        {viewing && <PropertySummary p={viewing} />}
      </Drawer>
    </>
  );
}

export default function PropertiesPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
