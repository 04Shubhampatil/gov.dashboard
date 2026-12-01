import { useEffect, useMemo, useState } from 'react';
import { Wand2 } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import { apiError } from '../../../api/client';
import PageHeader from '../../../components/layout/PageHeader';
import DataTable from '../../../components/DataTable';
import RowActions from '../../../components/RowActions';
import RequireGp from '../../../components/egram/RequireGp';
import { Badge, Button, Drawer, FormField, Input, Select, Textarea, useConfirm } from '../../../components/ui';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { rs, useFinancialYears } from '../../../utils/egramPrint';

const MODULE = 'legacy-65';
const BALANCE = [
  { value: 'pending', label: 'बाकी असलेल्या' },
  { value: 'paid', label: 'पूर्ण वसूल' },
];
const dec = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
const s = (v) => (v === null || v === undefined ? '' : String(v));

/** Edit drawer: arrears / current per head, penalty, notice fee, discount. */
function DemandEditor({ api, demand, onClose, onSaved }) {
  const [v, setV] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!demand) return;
    setErrors({});
    setV({
      heads: Object.fromEntries(demand.heads.map((h) => [h.key, { old: s(h.old), current: s(h.current) }])),
      penaltyOld: s(demand.penaltyOld.amount),
      penaltyCurrent: s(demand.penaltyCurrent.amount),
      noticeFee: s(demand.noticeFee.amount),
      discount: s(demand.discount.amount),
      remarks: demand.remarks || '',
    });
  }, [demand]);
  if (!demand || !v) return null;

  const total =
    Object.values(v.heads).reduce((t, h) => t + (Number(h.old) || 0) + (Number(h.current) || 0), 0) +
    (Number(v.penaltyOld) || 0) + (Number(v.penaltyCurrent) || 0) + (Number(v.noticeFee) || 0) - (Number(v.discount) || 0);
  const setHead = (k, part) => (e) => setV((x) => ({ ...x, heads: { ...x.heads, [k]: { ...x.heads[k], [part]: dec(e.target.value) } } }));
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: k === 'remarks' ? e.target.value : dec(e.target.value) }));
  const num = (x) => Number(x) || 0;

  const save = async () => {
    setSaving(true);
    setErrors({});
    try {
      await api.update(demand.id, {
        heads: Object.fromEntries(Object.entries(v.heads).map(([k, h]) => [k, { old: num(h.old), current: num(h.current) }])),
        penaltyOld: num(v.penaltyOld),
        penaltyCurrent: num(v.penaltyCurrent),
        noticeFee: num(v.noticeFee),
        discount: num(v.discount),
        remarks: v.remarks,
      });
      notifySuccess('कर मागणी अद्ययावत केली');
      onSaved();
    } catch (err) {
      const e = apiError(err);
      if (e.details?.length) setErrors(Object.fromEntries(e.details.map((d) => [d.field, d.message])));
      else showApiError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      open
      onClose={onClose}
      width="max-w-2xl"
      title={`मालमत्ता क्र. ${demand.propertyNo} — कर मागणी`}
      description={`${demand.owner} · ${demand.ward} · आर्थिक वर्ष ${demand.financialYear}`}
      footer={
        <>
          <span className="mr-auto text-sm text-slate-600">
            एकूण देय: <b className="text-slate-900">{rs(total)}</b>
          </span>
          <Button variant="secondary" onClick={onClose}>रद्द करा</Button>
          <Button loading={saving} onClick={save}>साठवा</Button>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">कर</th>
                <th className="px-3 py-2 font-medium">मागील बाकी</th>
                <th className="px-3 py-2 font-medium">चालू कर</th>
                <th className="px-3 py-2 text-right font-medium">वसूल</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {demand.heads.map((h) => (
                <tr key={h.key}>
                  <td className="px-3 py-2 font-medium text-slate-800">{h.label}</td>
                  {['old', 'current'].map((part) => (
                    <td key={part} className="px-3 py-2">
                      <Input aria-label={`${h.label} ${part === 'old' ? 'मागील' : 'चालू'}`} inputMode="decimal" className="h-9" value={v.heads[h.key][part]} error={errors[`heads.${h.key}.${part}`]} onChange={setHead(h.key, part)} />
                      {errors[`heads.${h.key}.${part}`] && <p className="mt-1 text-xs text-rose-600">{errors[`heads.${h.key}.${part}`]}</p>}
                    </td>
                  ))}
                  <td className="px-3 py-2 text-right text-xs text-slate-500 tabular-nums">{rs(h.collectedOld + h.collectedCurrent)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {[
            ['penaltyOld', 'दंड (मागील)'],
            ['penaltyCurrent', 'दंड (चालू)'],
            ['noticeFee', 'नोटीस फी'],
            ['discount', 'सूट रक्कम (−)'],
          ].map(([k, l]) => (
            <FormField key={k} id={`d-${k}`} label={l} error={errors[k]}>
              <Input id={`d-${k}`} inputMode="decimal" value={v[k]} error={errors[k]} onChange={set(k)} />
            </FormField>
          ))}
          <FormField id="d-remarks" label="शेरा" className="sm:col-span-2">
            <Textarea id="d-remarks" rows={2} maxLength={500} value={v.remarks} onChange={set('remarks')} />
          </FormField>
        </div>
        <p className="text-xs text-slate-500">वसूल झालेल्या रकमेपेक्षा कोणतीही रक्कम कमी करता येत नाही. चालू कर नमुना ८ मधून आपोआप येतो; जुन्या कागदी नोंदीतील थकबाकी येथे भरा.</p>
      </div>
    </Drawer>
  );
}

function Screen() {
  const { can } = useAuth();
  const { gp } = useGp();
  const confirm = useConfirm();
  const api = useMemo(() => egramApi.n9(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [opts, setOpts] = useState({ wards: [] });
  const [f, setF] = useState({ financialYearId: '', wardId: '', balance: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);

  // no year is pre-selected: the list opens on every year
  useEffect(() => {
    egramApi.properties(gp.id).options().then(setOpts).catch(() => {});
  }, [gp.id]);

  const fyLabel = years.find((y) => String(y.value) === f.financialYearId)?.label;
  const generate = async () => {
    try {
      const p = await api.preview(f.financialYearId);
      const todo = p.properties - p.existing;
      if (todo <= 0) {
        notifySuccess(`आर्थिक वर्ष ${fyLabel} साठी सर्व मालमत्तांची मागणी आधीच तयार आहे`);
        return;
      }
      const ok = await confirm({
        title: `कर मागणी तयार करायची? (${fyLabel})`,
        description: `${todo} मालमत्तांची मागणी नमुना ८ मधील करावरून तयार होईल; मागील वर्षाची न भरलेली रक्कम थकबाकी म्हणून येईल. आधी तयार झालेल्या ${p.existing} मागण्या बदलणार नाहीत.`,
        confirmLabel: 'मागणी तयार करा',
      });
      if (!ok) return;
      setBusy(true);
      const r = await api.generate(f.financialYearId);
      notifySuccess(`${r.created} मालमत्तांची कर मागणी तयार झाली`);
      setReloadKey((k) => k + 1);
    } catch (err) {
      showApiError(err);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (row) => {
    const ok = await confirm({ title: 'कर मागणी हटवायची?', description: `मालमत्ता क्र. ${row.propertyNo} ची ${row.financialYear} ची मागणी हटवली जाईल.`, confirmLabel: 'हटवा', tone: 'danger' });
    if (!ok) return;
    try {
      await api.remove(row.id);
      notifySuccess('कर मागणी हटवली');
      setReloadKey((k) => k + 1);
    } catch (err) {
      showApiError(err);
    }
  };

  const columns = [
    { header: 'अ.क्रं.', serial: true, className: 'w-14' },
    { header: 'मि. नं.', key: 'propertyNo', sortKey: 'propertyNo', render: (r) => <b className="text-slate-900">{r.propertyNo}</b> },
    { header: 'वॉर्ड', key: 'ward', sortKey: 'ward' },
    { header: 'कर देणाऱ्याचे नाव', key: 'owner', sortKey: 'owner', render: (r) => <span className="font-medium text-slate-900">{r.owner}</span> },
    ...['building', 'health', 'light', 'water', 'open_land'].map((k, i) => ({
      header: ['इमारत', 'आरोग्य', 'दिवाबत्ती', 'पाणीपट्टी', 'पडसर'][i],
      align: 'right',
      render: (r) => {
        const h = r.heads.find((x) => x.key === k);
        return <span className="tabular-nums">{rs(h.total)}</span>;
      },
      excel: (r) => r.heads.find((x) => x.key === k).total,
    })),
    { header: 'दंड / नोटीस', align: 'right', render: (r) => rs(r.penaltyOld.amount + r.penaltyCurrent.amount + r.noticeFee.amount), excel: (r) => r.penaltyOld.amount + r.penaltyCurrent.amount + r.noticeFee.amount },
    { header: 'सूट', align: 'right', render: (r) => (r.discount.amount ? `−${rs(r.discount.amount)}` : '—'), excel: (r) => r.discount.amount },
    { header: 'एकूण कर', key: 'total', sortKey: 'total', align: 'right', render: (r) => <b className="tabular-nums">{rs(r.total)}</b>, excel: (r) => r.total },
    { header: 'वसूल', align: 'right', render: (r) => <span className="text-emerald-700 tabular-nums">{rs(r.collected)}</span>, excel: (r) => r.collected },
    { header: 'बाकी', align: 'right', render: (r) => (r.pending > 0 ? <Badge tone="warning">{rs(r.pending)}</Badge> : <Badge tone="success">पूर्ण</Badge>), excel: (r) => r.pending },
    {
      header: 'कृती',
      export: false,
      align: 'right',
      render: (r) => <RowActions module={MODULE} row={r} onEdit={async (row) => { try { setEditing(await api.get(row.id)); } catch (err) { showApiError(err); } }} onDelete={r.collected ? undefined : remove} />,
    },
  ];

  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v ? String(v) : '' }));

  return (
    <>
      <PageHeader
        title="वार्षिक कर मागणी"
        subtitle="नमुना क्रमांक ९"
        description="नमुना ८ मधील करावरून प्रत्येक मालमत्तेची वार्षिक मागणी, थकबाकी व वसुली"
        actions={(can('legacy-64', 'create') || can(MODULE, 'create')) && f.financialYearId && <Button icon={Wand2} loading={busy} onClick={generate}>मागणी तयार करा ({fyLabel})</Button>}
      />
      {(
        <DataTable
          columns={columns}
          fetcher={api.list}
          params={f}
          reloadKey={reloadKey}
          excelName={`नमुना ९ कर मागणी ${fyLabel || ''}`}
          caption="Annual tax demand"
          searchPlaceholder="मि. नं. किंवा नाव…"
          emptyTitle="या वर्षासाठी अजून मागणी तयार केलेली नाही"
          emptyDescription="'मागणी तयार करा' दाबल्यावर नमुना ८ मधील सर्व मालमत्तांची मागणी तयार होईल."
          filters={
            <>
              <Select className="w-full sm:w-40" aria-label="आर्थिक वर्ष" options={years} value={f.financialYearId} placeholder="सर्व वर्षे" onChange={set('financialYearId')} />
              <Select className="w-full sm:w-48" aria-label="वॉर्ड" placeholder="सर्व वॉर्ड" options={opts.wards} value={f.wardId} onChange={set('wardId')} />
              <Select className="w-full sm:w-44" aria-label="बाकी" placeholder="सर्व मागण्या" options={BALANCE} value={f.balance} onChange={set('balance')} />
            </>
          }
        />
      )}
      <DemandEditor api={api} demand={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setReloadKey((k) => k + 1); }} />
    </>
  );
}

export default function DemandPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
