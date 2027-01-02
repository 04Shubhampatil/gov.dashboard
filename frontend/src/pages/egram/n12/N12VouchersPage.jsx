import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Ban, CheckCircle2, Pencil, Plus, Printer } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import { mastersApi } from '../../../api/masters';
import PageHeader from '../../../components/layout/PageHeader';
import DataTable from '../../../components/DataTable';
import RequireGp from '../../../components/egram/RequireGp';
import { Badge, Button, FormField, IconButton, Input, Modal, Select, Textarea } from '../../../components/ui';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { dmy, n12VoucherHtml, printDocument, rs, useFinancialYears } from '../../../utils/egramPrint';

const MODULE = 'legacy-90';
const today = () => new Date().toISOString().slice(0, 10);
const ISSUED = [
  { value: 'no', label: 'न काढलेली' },
  { value: 'yes', label: 'काढलेली' },
];
const STATES = [
  { value: 'valid', label: 'वैध' },
  { value: 'cancelled', label: 'रद्द' },
  { value: 'all', label: 'सर्व' },
];

/**
 * आकस्मित खर्चाचे प्रमाणक — voucher register. "काढणे" (issue) marks the voucher paid out;
 * the same list serves प्रमाणक (व्हाऊचर) काढणे.
 */
function Screen() {
  const { can } = useAuth();
  const { gp } = useGp();
  const navigate = useNavigate();
  const api = useMemo(() => egramApi.n12(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [funds, setFunds] = useState([]);
  const [f, setF] = useState({ financialYearId: '', fundId: '', issued: '', state: 'all' }); // cancelled entries are listed too (marked); the स्थिती filter narrows it
  const [reloadKey, setReloadKey] = useState(0);
  const [issuing, setIssuing] = useState(null);
  const [issueDate, setIssueDate] = useState(today());
  const [issueError, setIssueError] = useState('');
  const [cancelling, setCancelling] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  // no year is pre-selected: the list opens on every year
  useEffect(() => {
    mastersApi.options('fund-name').then((l) => setFunds(l.map((x) => ({ value: x.id, label: x.name })))).catch(() => {});
  }, []);

  const print = async (r) => {
    try {
      printDocument(`प्रमाणक ${r.voucherNo}`, n12VoucherHtml(gp, await api.get(r.id)));
    } catch (e) {
      showApiError(e);
    }
  };
  const issue = async () => {
    setBusy(true);
    setIssueError('');
    try {
      await api.issue(issuing.id, issueDate);
      notifySuccess(`प्रमाणक क्र. ${issuing.voucherNo} काढले`);
      setIssuing(null);
      setReloadKey((k) => k + 1);
    } catch (err) {
      setIssueError(showApiError(err).details[0]?.message || '');
    } finally {
      setBusy(false);
    }
  };
  const cancel = async () => {
    setBusy(true);
    try {
      await api.cancel(cancelling.id, reason.trim());
      notifySuccess('प्रमाणक रद्द केले');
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
    { header: 'अ.क्र.', serial: true, className: 'w-14' },
    { header: 'व्हा. क्र.', key: 'voucherNo', sortKey: 'voucherNo', render: (r) => <b className="text-slate-900">{r.voucherNo}</b> },
    { header: 'खर्च दिनांक', key: 'expenseDate', sortKey: 'expenseDate', render: (r) => dmy(r.expenseDate) },
    { header: 'फंडाचे नाव', key: 'fund' },
    { header: 'कोणास अदा केले', key: 'payeeName', sortKey: 'payeeName', render: (r) => <span className="font-medium text-slate-900">{r.payeeName}</span> },
    { header: 'खाते नाव', key: 'account' },
    { header: 'कोणत्या कारणासाठी', key: 'purpose', render: (r) => <span className="line-clamp-2 max-w-[260px] text-xs">{r.purpose}</span> },
    { header: 'खर्च प्रकार', key: 'expenseTypeLabel' },
    { header: 'एकूण बिल', key: 'billAmount', sortKey: 'billAmount', align: 'right', render: (r) => rs(r.billAmount), excel: (r) => r.billAmount },
    { header: 'एकूण कपाती', key: 'totalDeductions', align: 'right', render: (r) => rs(r.totalDeductions), excel: (r) => r.totalDeductions },
    { header: 'अदा रक्कम', key: 'paidAmount', sortKey: 'paidAmount', align: 'right', render: (r) => <b className="tabular-nums">{rs(r.paidAmount)}</b>, excel: (r) => r.paidAmount },
    { header: 'अदा प्रकार', key: 'paymentModeLabel', render: (r) => (r.chequeNo ? `${r.paymentModeLabel} · ${r.chequeNo}` : r.paymentModeLabel) },
    {
      header: 'स्थिती',
      render: (r) => (r.isCancelled ? <Badge tone="danger">रद्द</Badge> : r.isIssued ? <Badge tone="success">काढले {dmy(r.issuedDate)}</Badge> : <Badge tone="warning">न काढलेले</Badge>),
      excel: (r) => (r.isCancelled ? 'रद्द' : r.isIssued ? `काढले ${dmy(r.issuedDate)}` : 'न काढलेले'),
    },
    {
      header: 'कृती',
      export: false,
      align: 'right',
      render: (r) => (
        <div className="flex justify-end gap-0.5">
          <IconButton icon={Printer} label="प्रमाणक छापा" tone="brand" onClick={() => print(r)} />
          {!r.isCancelled && !r.isIssued && can(MODULE, 'edit') && <IconButton icon={Pencil} label="बदल" tone="brand" onClick={() => navigate(`/gp/n12/vouchers/${r.id}/edit`)} />}
          {!r.isCancelled && !r.isIssued && can('legacy-91', 'create') && <IconButton icon={CheckCircle2} label="प्रमाणक काढणे (अदा)" tone="success" onClick={() => { setIssueError(''); setIssueDate(today()); setIssuing(r); }} />}
          {!r.isCancelled && can(MODULE, 'delete') && <IconButton icon={Ban} label="प्रमाणक रद्द करा" tone="danger" onClick={() => setCancelling(r)} />}
        </div>
      ),
    },
  ];
  const set = (k) => (x) => setF((o) => ({ ...o, [k]: x ? String(x) : '' }));

  return (
    <>
      <PageHeader title="आकस्मित खर्चाचे प्रमाणक" subtitle="नमुना क्रमांक १२" description="खर्चाची प्रमाणके (व्हाउचर), त्यांचे काढणे व रद्द करणे" actions={can(MODULE, 'create') && <Button icon={Plus} onClick={() => navigate('/gp/n12/vouchers/new')}>नवीन प्रमाणक</Button>} />
      {(
        <DataTable
          columns={columns}
          fetcher={api.list}
          params={f}
          reloadKey={reloadKey}
          excelName="नमुना १२ प्रमाणक"
          caption="Expense vouchers"
          searchPlaceholder="व्हा. क्र., नाव, कारण…"
          emptyTitle="प्रमाणके नाहीत"
          emptyAction={can(MODULE, 'create') && <Button icon={Plus} variant="secondary" onClick={() => navigate('/gp/n12/vouchers/new')}>नवीन प्रमाणक</Button>}
          filters={
            <>
              <Select className="w-full sm:w-36" aria-label="आर्थिक वर्ष" options={years} value={f.financialYearId} placeholder="सर्व वर्षे" onChange={set('financialYearId')} />
              <Select className="w-full sm:w-48" aria-label="फंड" placeholder="सर्व फंड" options={funds} value={f.fundId} onChange={set('fundId')} />
              <Select className="w-full sm:w-40" aria-label="काढणे" placeholder="सर्व" options={ISSUED} value={f.issued} onChange={set('issued')} />
              <Select className="w-full sm:w-32" aria-label="स्थिती" options={STATES} value={f.state} isClearable={false} onChange={set('state')} />
            </>
          }
        />
      )}

      <Modal
        open={Boolean(issuing)}
        onClose={() => setIssuing(null)}
        title={issuing ? `प्रमाणक क्र. ${issuing.voucherNo} काढायचे?` : ''}
        description={issuing ? `${issuing.payeeName} यांना ${rs(issuing.paidAmount)} (${issuing.paymentModeLabel}) अदा केल्याची नोंद होईल. काढल्यानंतर प्रमाणक बदलता येणार नाही.` : ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => setIssuing(null)}>रद्द करा</Button>
            <Button variant="success" loading={busy} disabled={!issueDate} onClick={issue}>काढणे</Button>
          </>
        }
      >
        <FormField id="n12-issue-date" label="व्हाउचर दिनांक" required error={issueError}>
          <Input id="n12-issue-date" data-autofocus type="date" max={today()} value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
        </FormField>
      </Modal>

      <Modal
        open={Boolean(cancelling)}
        onClose={() => setCancelling(null)}
        title={cancelling ? `प्रमाणक क्र. ${cancelling.voucherNo} रद्द करायचे?` : ''}
        description="रद्द केलेले प्रमाणक अहवालात रद्द म्हणून दिसेल; त्याचा चेक क्रमांक पुन्हा वापरता येईल."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelling(null)}>नाही</Button>
            <Button variant="danger" loading={busy} disabled={reason.trim().length < 3} onClick={cancel}>प्रमाणक रद्द करा</Button>
          </>
        }
      >
        <FormField id="n12-cancel" label="रद्द करण्याचे कारण" required>
          <Textarea id="n12-cancel" data-autofocus rows={3} maxLength={255} value={reason} onChange={(e) => setReason(e.target.value)} />
        </FormField>
      </Modal>
    </>
  );
}

export default function N12VouchersPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
