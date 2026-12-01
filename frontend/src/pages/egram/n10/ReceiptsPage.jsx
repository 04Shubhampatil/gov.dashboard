import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Ban, Plus, Printer } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import DataTable from '../../../components/DataTable';
import DetailList from '../../../components/DetailList';
import RequireGp from '../../../components/egram/RequireGp';
import { Badge, Button, Drawer, FormField, IconButton, Input, Modal, Select, Textarea } from '../../../components/ui';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { dmy, printDocument, receiptHtml, rs, useFinancialYears } from '../../../utils/egramPrint';

const STATES = [
  { value: 'valid', label: 'वैध पावत्या' },
  { value: 'cancelled', label: 'रद्द पावत्या' },
  { value: 'all', label: 'सर्व' },
];

/** कर व फी पावती अहवाल — नमुना १० register with print and cancel. */
function Screen() {
  const { can } = useAuth();
  const { gp } = useGp();
  const navigate = useNavigate();
  const api = useMemo(() => egramApi.n10(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [books, setBooks] = useState([]);
  const [f, setF] = useState({ financialYearId: '', bookId: '', from: '', to: '', state: 'all' }); // cancelled entries are listed too (marked); the स्थिती filter narrows it
  const [reloadKey, setReloadKey] = useState(0);
  const [viewing, setViewing] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  // no year is pre-selected: the list opens on every year
  useEffect(() => {
    if (f.financialYearId) api.books(f.financialYearId).then(setBooks).catch(() => setBooks([]));
  }, [api, f.financialYearId]);

  const print = (r) => {
    try {
      printDocument(`पावती ${r.receiptNo}`, receiptHtml(gp, r));
    } catch (e) {
      showApiError(e);
    }
  };
  const cancel = async () => {
    setBusy(true);
    try {
      await api.cancel(cancelling.id, reason.trim());
      notifySuccess('पावती रद्द केली');
      setCancelling(null);
      setReason('');
      setReloadKey((k) => k + 1);
    } catch (err) {
      showApiError(err);
    } finally {
      setBusy(false);
    }
  };
  const head = (r, k) => r.heads.find((h) => h.key === k);

  const columns = [
    { header: 'अ.क्रं.', serial: true, className: 'w-14' },
    { header: 'बुक / पावती नं.', key: 'receiptNo', sortKey: 'receiptNo', render: (r) => <b className="text-slate-900">{r.bookNo} / {r.receiptNo}</b>, excel: (r) => `${r.bookNo}/${r.receiptNo}` },
    { header: 'दिनांक', key: 'receiptDate', sortKey: 'receiptDate', render: (r) => dmy(r.receiptDate) },
    { header: 'मि. नं.', key: 'propertyNo', sortKey: 'propertyNo' },
    { header: 'रक्कम भरणाऱ्याचे नाव', key: 'payerName', render: (r) => <span className="font-medium text-slate-900">{r.payerName}</span> },
    ...[['building', 'घर'], ['health', 'आरोग्य'], ['light', 'दिवाबत्ती'], ['water', 'पाणीपट्टी'], ['open_land', 'पडसर']].map(([k, l]) => ({
      header: l,
      align: 'right',
      render: (r) => <span className="text-xs tabular-nums">{rs(head(r, k).total)}</span>,
      excel: (r) => head(r, k).total,
    })),
    { header: 'दंड/नोटीस', align: 'right', render: (r) => rs(r.penaltyOld + r.penaltyCurrent + r.noticeFee), excel: (r) => r.penaltyOld + r.penaltyCurrent + r.noticeFee },
    { header: 'जमा रक्कम', key: 'amount', sortKey: 'amount', align: 'right', render: (r) => <b className="tabular-nums">{rs(r.amount)}</b>, excel: (r) => r.amount },
    { header: 'वसूल प्रकार', key: 'paymentModeLabel', render: (r) => r.paymentModeLabel },
    { header: 'स्थिती', render: (r) => (r.isCancelled ? <Badge tone="danger">रद्द</Badge> : <Badge tone="success">वैध</Badge>), excel: (r) => (r.isCancelled ? 'रद्द' : 'वैध') },
    {
      header: 'कृती',
      export: false,
      align: 'right',
      render: (r) => (
        <div className="flex justify-end gap-0.5">
          <IconButton icon={Printer} label="पावती छापा" tone="brand" onClick={() => print(r)} />
          <IconButton icon={Plus} label="तपशील" tone="brand" onClick={() => setViewing(r)} />
          {!r.isCancelled && can('legacy-72', 'edit') && <IconButton icon={Ban} label="पावती रद्द करा" tone="danger" onClick={() => setCancelling(r)} />}
        </div>
      ),
    },
  ];
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v ? String(v) : '' }));

  return (
    <>
      <PageHeader
        title="कर व फी पावती अहवाल"
        subtitle="नमुना क्रमांक १०"
        description="पावती छापणे व रद्द करणे येथून करता येते"
        actions={can('legacy-74', 'create') && <Button icon={Plus} onClick={() => navigate('/gp/n10/collect')}>कर वसुली</Button>}
      />
      {(
        <DataTable
          columns={columns}
          fetcher={api.list}
          params={f}
          reloadKey={reloadKey}
          excelName="नमुना १० पावती अहवाल"
          caption="Receipt register"
          searchPlaceholder="पावती नं., मि. नं., नाव…"
          emptyTitle="पावत्या नाहीत"
          filters={
            <>
              <Select className="w-full sm:w-36" aria-label="आर्थिक वर्ष" options={years} value={f.financialYearId} placeholder="सर्व वर्षे" onChange={set('financialYearId')} />
              <Select className="w-full sm:w-44" aria-label="बुक" placeholder="सर्व बुक" options={books} value={f.bookId} onChange={set('bookId')} />
              <Input aria-label="दिनांक पासून" type="date" className="w-full sm:w-40" value={f.from} onChange={(e) => setF((x) => ({ ...x, from: e.target.value }))} />
              <Input aria-label="दिनांक पर्यंत" type="date" className="w-full sm:w-40" value={f.to} onChange={(e) => setF((x) => ({ ...x, to: e.target.value }))} />
              <Select className="w-full sm:w-36" aria-label="स्थिती" options={STATES} value={f.state} isClearable={false} onChange={set('state')} />
            </>
          }
        />
      )}

      <Drawer open={Boolean(viewing)} onClose={() => setViewing(null)} title={viewing ? `पावती ${viewing.bookNo} / ${viewing.receiptNo}` : ''} description={viewing ? `${viewing.payerName} · मि. नं. ${viewing.propertyNo}` : ''}>
        {viewing && (
          <DetailList
            items={[
              { label: 'दिनांक', value: dmy(viewing.receiptDate) },
              { label: 'आर्थिक वर्ष', value: viewing.financialYear },
              { label: 'वॉर्ड / रस्ता', value: `${viewing.ward} · ${viewing.road}` },
              ...viewing.heads.filter((h) => h.total).map((h) => ({ label: h.label, value: `${rs(h.old)} + ${rs(h.current)} = ${rs(h.total)}` })),
              ...(viewing.penaltyOld + viewing.penaltyCurrent ? [{ label: 'दंड', value: rs(viewing.penaltyOld + viewing.penaltyCurrent) }] : []),
              ...(viewing.noticeFee ? [{ label: 'नोटीस फी', value: rs(viewing.noticeFee) }] : []),
              ...(viewing.discount ? [{ label: 'सूट', value: `−${rs(viewing.discount)}` }] : []),
              { label: 'जमा रक्कम', value: <b>{rs(viewing.amount)}</b> },
              { label: 'वसूल प्रकार', value: viewing.paymentModeLabel },
              ...(viewing.bank ? [{ label: 'जमा बँक', value: viewing.bank }] : []),
              ...(viewing.chequeNo ? [{ label: 'चेक', value: `${viewing.chequeNo} · ${dmy(viewing.chequeDate)} · ${viewing.draweeBank}` }] : []),
              ...(viewing.ref1 ? [{ label: 'संदर्भ', value: [viewing.ref1, viewing.ref2].filter(Boolean).join(' / ') }] : []),
              ...(viewing.isCancelled ? [{ label: 'रद्द', value: `${dmy(viewing.cancelledAt)} — ${viewing.cancelReason}` }] : []),
            ]}
          />
        )}
      </Drawer>

      <Modal
        open={Boolean(cancelling)}
        onClose={() => setCancelling(null)}
        title={cancelling ? `पावती ${cancelling.bookNo} / ${cancelling.receiptNo} रद्द करायची?` : ''}
        description="रद्द केल्यावर ही रक्कम पुन्हा बाकी म्हणून दिसेल. पावती क्रमांक पुन्हा वापरता येणार नाही."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelling(null)}>नाही</Button>
            <Button variant="danger" loading={busy} disabled={reason.trim().length < 3} onClick={cancel}>पावती रद्द करा</Button>
          </>
        }
      >
        <FormField id="cancel-reason" label="रद्द करण्याचे कारण" required>
          <Textarea id="cancel-reason" data-autofocus rows={3} maxLength={255} value={reason} onChange={(e) => setReason(e.target.value)} />
        </FormField>
      </Modal>
    </>
  );
}

export default function ReceiptsPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
