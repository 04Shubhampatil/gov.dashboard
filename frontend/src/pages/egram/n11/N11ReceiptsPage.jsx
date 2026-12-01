import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Ban, Plus, Printer } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import DataTable from '../../../components/DataTable';
import RequireGp from '../../../components/egram/RequireGp';
import { Badge, Button, FormField, IconButton, Input, Modal, Select, Textarea } from '../../../components/ui';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { dmy, n11ReceiptHtml, printDocument, rs, useFinancialYears } from '../../../utils/egramPrint';

const MODULE = 'legacy-44';
const STATES = [
  { value: 'valid', label: 'वैध पावत्या' },
  { value: 'cancelled', label: 'रद्द पावत्या' },
  { value: 'all', label: 'सर्व' },
];

/** नमुना ११ receipt list with print and cancel. */
function Screen() {
  const { can } = useAuth();
  const { gp } = useGp();
  const navigate = useNavigate();
  const api = useMemo(() => egramApi.n11(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [f, setF] = useState({ financialYearId: '', from: '', to: '', state: 'all' }); // cancelled entries are listed too (marked); the स्थिती filter narrows it
  const [reloadKey, setReloadKey] = useState(0);
  const [cancelling, setCancelling] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  // no year is pre-selected: the list opens on every year

  const cancel = async () => {
    setBusy(true);
    try {
      await api.cancelReceipt(cancelling.id, reason.trim());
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

  const columns = [
    { header: 'अ.क्रं.', serial: true, className: 'w-14' },
    { header: 'बुक / पावती नं.', key: 'receiptNo', sortKey: 'receiptNo', render: (r) => <b className="text-slate-900">{r.bookNo} / {r.receiptNo}</b>, excel: (r) => `${r.bookNo}/${r.receiptNo}` },
    { header: 'दिनांक', key: 'receiptDate', sortKey: 'receiptDate', render: (r) => dmy(r.receiptDate) },
    { header: 'मागणीदार', key: 'name', sortKey: 'name', render: (r) => <span className="font-medium text-slate-900">{r.demandantNo} · {r.name}</span> },
    { header: 'मागणीचे स्वरूप', key: 'type' },
    { header: 'मागील', key: 'oldPaid', align: 'right', render: (r) => rs(r.oldPaid) },
    { header: 'चालू', key: 'currentPaid', align: 'right', render: (r) => rs(r.currentPaid) },
    { header: 'जमा रक्कम', key: 'amount', sortKey: 'amount', align: 'right', render: (r) => <b className="tabular-nums">{rs(r.amount)}</b> },
    { header: 'वसूल प्रकार', key: 'paymentModeLabel' },
    { header: 'स्थिती', render: (r) => (r.isCancelled ? <Badge tone="danger">रद्द</Badge> : <Badge tone="success">वैध</Badge>), excel: (r) => (r.isCancelled ? 'रद्द' : 'वैध') },
    {
      header: 'कृती',
      export: false,
      align: 'right',
      render: (r) => (
        <div className="flex justify-end gap-0.5">
          <IconButton icon={Printer} label="पावती छापा" tone="brand" onClick={() => { try { printDocument(`पावती ${r.receiptNo}`, n11ReceiptHtml(gp, r)); } catch (e) { showApiError(e); } }} />
          {!r.isCancelled && can(MODULE, 'edit') && <IconButton icon={Ban} label="पावती रद्द करा" tone="danger" onClick={() => setCancelling(r)} />}
        </div>
      ),
    },
  ];
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v ? String(v) : '' }));

  return (
    <>
      <PageHeader title="किरकोळ मागणी पावत्या" subtitle="नमुना क्रमांक ११" actions={can(MODULE, 'create') && <Button icon={Plus} onClick={() => navigate('/gp/n11/collect')}>किरकोळ मागणी वसूल</Button>} />
      {(
        <DataTable
          columns={columns}
          fetcher={api.receipts}
          params={f}
          reloadKey={reloadKey}
          excelName="नमुना ११ पावत्या"
          caption="Receipts"
          emptyTitle="पावत्या नाहीत"
          filters={
            <>
              <Select className="w-full sm:w-36" aria-label="आर्थिक वर्ष" options={years} value={f.financialYearId} placeholder="सर्व वर्षे" onChange={set('financialYearId')} />
              <Input aria-label="दिनांक पासून" type="date" className="w-full sm:w-40" value={f.from} onChange={(e) => setF((x) => ({ ...x, from: e.target.value }))} />
              <Input aria-label="दिनांक पर्यंत" type="date" className="w-full sm:w-40" value={f.to} onChange={(e) => setF((x) => ({ ...x, to: e.target.value }))} />
              <Select className="w-full sm:w-36" aria-label="स्थिती" options={STATES} value={f.state} isClearable={false} onChange={set('state')} />
            </>
          }
        />
      )}
      <Modal
        open={Boolean(cancelling)}
        onClose={() => setCancelling(null)}
        title={cancelling ? `पावती ${cancelling.bookNo} / ${cancelling.receiptNo} रद्द करायची?` : ''}
        description="रद्द केल्यावर ही रक्कम पुन्हा बाकी म्हणून दिसेल."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelling(null)}>नाही</Button>
            <Button variant="danger" loading={busy} disabled={reason.trim().length < 3} onClick={cancel}>पावती रद्द करा</Button>
          </>
        }
      >
        <FormField id="n11-cancel" label="रद्द करण्याचे कारण" required>
          <Textarea id="n11-cancel" data-autofocus rows={3} maxLength={255} value={reason} onChange={(e) => setReason(e.target.value)} />
        </FormField>
      </Modal>
    </>
  );
}

export default function N11ReceiptsPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
