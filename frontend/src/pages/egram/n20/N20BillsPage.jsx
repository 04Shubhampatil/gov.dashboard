import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Badge, Button, Card, Drawer, EmptyState, FormField, IconButton, Input, Select } from '../../../components/ui';
import { useConfirm } from '../../../components/ui/ConfirmDialog';
import cn from '../../../components/ui/cn';
import useForm from '../../../utils/useForm';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { dmy, rs } from '../../../utils/egramPrint';
import { num, td, th, today } from '../n5/shared';

const MODULE = 'legacy-44';
const FORM_ID = 'n20-bill-form';
const KINDS = [
  { value: 'running', label: 'चालू देयक' },
  { value: 'final', label: 'अंतिम देयक' },
];
const DED = [
  ['incomeTax', 'आयकर'],
  ['gstTds', 'जीएसटी (TDS)'],
  ['royalty', 'स्वामित्व धन'],
  ['labourCess', 'कामगार उपकर'],
  ['otherDeduction', 'इतर कपात'],
];
const EMPTY = { billDate: '', kind: 'running', securityPct: '', incomeTax: '', gstTds: '', royalty: '', labourCess: '', otherDeduction: '', voucherId: '', remarks: '' };
const dec = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');

/** कामाचे देयक (२०) ख — running and final bills of a work from its measurement book. */
function Screen() {
  const { can } = useAuth();
  const { gp } = useGp();
  const confirm = useConfirm();
  const api = useMemo(() => egramApi.n20(gp.id), [gp.id]);
  const worksApi = useMemo(() => egramApi.master(gp.id, 'n20-works'), [gp.id]);
  const [works, setWorks] = useState([]);
  const [workId, setWorkId] = useState('');
  const [pos, setPos] = useState(null);
  const [bills, setBills] = useState([]);
  const [vouchers, setVouchers] = useState([]);
  const [open, setOpen] = useState(false);
  const form = useForm(EMPTY, { billDate: { required: true } });
  const v = form.values;

  useEffect(() => {
    worksApi.options().then((l) => setWorks(l.map((w) => ({ value: w.id, label: w.label })))).catch(() => setWorks([]));
    api.vouchers().then((l) => setVouchers(l.map((x) => ({ value: x.id, label: x.label })))).catch(() => setVouchers([]));
  }, [api, worksApi]);
  const load = useCallback(() => {
    if (!workId) { setPos(null); setBills([]); return; }
    api.position({ workId }).then(setPos).catch((e) => { setPos(null); showApiError(e); });
    api.bills({ workId, limit: 200, sort: 'billDate', order: 'asc' }).then((r) => setBills(r.data || r)).catch(() => setBills([]));
  }, [api, workId]);
  useEffect(() => { load(); }, [load]);

  // the bill covers everything measured up to its date that isn't billed yet
  const gross = pos ? Math.max(0, pos.available) : 0;
  const security = Math.round(gross * (Number(v.securityPct) || 0)) / 100;
  const deductions = security + DED.reduce((s, [k]) => s + (Number(v[k]) || 0), 0);
  const net = gross - deductions;

  const openAdd = () => { form.reset({ ...EMPTY, billDate: today() }); setOpen(true); };
  const save = async () => {
    if (!form.validate()) return;
    const body = { workId: Number(workId), billDate: v.billDate, kind: v.kind, securityPct: Number(v.securityPct) || 0, voucherId: v.voucherId ? Number(v.voucherId) : null, remarks: v.remarks || null, ...Object.fromEntries(DED.map(([k]) => [k, Number(v[k]) || 0])) };
    const done = await form.submit(() => api.createBill(body));
    if (done) { notifySuccess('देयक तयार केले'); setOpen(false); load(); }
  };
  const remove = async (b) => {
    if (!(await confirm({ title: `देयक क्र. ${b.billNo} हटवायचे?`, description: 'फक्त शेवटचे देयक हटवता येते; त्यातील मोजमाप पुन्हा देयकासाठी उपलब्ध होईल.', confirmLabel: 'हटवा', tone: 'danger' }))) return;
    try { await api.removeBill(b.id); notifySuccess('देयक हटवले'); load(); } catch (e) { showApiError(e); }
  };

  return (
    <>
      <PageHeader
        title="कामाचे देयक (२०) ख"
        subtitle="नमुना क्रमांक २०"
        description="मोजमाप वहीतील कामाच्या किंमतीवरून चालू / अंतिम देयक; अनामत व इतर कपात वजा करून निव्वळ देय"
        actions={can(MODULE, 'create') && pos && !pos.finalised && <Button icon={Plus} onClick={openAdd} disabled={pos.available <= 0}>देयक तयार करा</Button>}
      />
      <Card className="mb-5 p-5">
        <FormField id="b20-work" label="काम" required><Select id="b20-work" options={works} value={workId} isClearable={false} placeholder={works.length ? 'काम निवडा' : "आधी 'कामाचा प्रकार माहिती' भरा"} onChange={(x) => setWorkId(x ? String(x) : '')} /></FormField>
      </Card>
      {!workId ? (
        <EmptyState title="काम निवडा" />
      ) : pos && (
        <>
          <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {[['अंदाजित रक्कम', pos.estimate === null ? '—' : rs(pos.estimate)], ['स्वीकृत निविदा', pos.accepted === null ? '—' : rs(pos.accepted)], ['मोजमाप (आजपर्यंत)', rs(pos.measured)], ['देयके दिली', rs(pos.billed)], ['देयक न झालेले काम', rs(pos.available)]].map(([l, val]) => (
              <Card key={l} className="p-4"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{l}</p><p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">{val}</p></Card>
            ))}
          </div>
          {pos.contractor && <p className="mb-3 text-sm text-slate-600">ठेकेदार: <b className="text-slate-900">{pos.contractor}</b>{pos.finalised && <Badge tone="success" className="ml-2">अंतिम देयक झाले</Badge>}</p>}
          {bills.length === 0 ? (
            <EmptyState title="या कामाचे देयक नाही" description={pos.available > 0 ? "'देयक तयार करा' दाबा" : 'आधी मोजमाप वहीत नोंद करा'} />
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1000px] text-sm">
                  <caption className="sr-only">देयके</caption>
                  <thead className="bg-slate-50 text-left text-xs text-slate-500">
                    <tr>{['क्र.', 'दिनांक', 'प्रकार', 'मोजमाप आजपर्यंत', 'पूर्वीची देयके', 'या देयकाची रक्कम', 'कपात', 'निव्वळ देय', 'प्रमाणक', ''].map((h, k) => <th key={h + k} className={th(k >= 3 && k <= 7)}>{h}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bills.map((b, i) => (
                      <tr key={b.id}>
                        <td className={`${td} font-medium text-slate-900`}>{b.billNo}</td>
                        <td className={td}>{dmy(b.billDate)}</td>
                        <td className={td}><Badge tone={b.kind === 'final' ? 'success' : 'brand'}>{b.kindLabel}</Badge></td>
                        <td className={num}>{rs(b.measuredUpto)}</td>
                        <td className={num}>{rs(b.previousBilled)}</td>
                        <td className={num}>{rs(b.gross)}</td>
                        <td className={num} title={`अनामत ${rs(b.security)} (${b.securityPct}%)`}>{rs(b.deductions)}</td>
                        <td className={`${num} font-semibold text-slate-900`}>{rs(b.net)}</td>
                        <td className={td}>{b.voucherNo ? `व्हा. ${b.voucherNo}` : '—'}</td>
                        <td className="px-3 py-1.5 text-right">{i === bills.length - 1 && can(MODULE, 'delete') && <IconButton icon={Trash2} label="हटवा" onClick={() => remove(b)} />}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        width="max-w-2xl"
        title={`कामाचे देयक क्र. ${pos?.nextBillNo || ''}`}
        description={works.find((w) => String(w.value) === workId)?.label}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>रद्द करा</Button>
            <Button type="submit" form={FORM_ID} loading={form.saving}>साठवा</Button>
          </>
        }
      >
        <form id={FORM_ID} noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="grid gap-5 sm:grid-cols-2">
          <FormField id="bl-date" label="देयक दिनांक" required error={form.errors.billDate} hint={pos?.lastMeasured ? `शेवटचे मोजमाप ${dmy(pos.lastMeasured)}` : undefined}><Input id="bl-date" type="date" value={v.billDate} error={form.errors.billDate} onChange={(e) => form.setField('billDate', e.target.value)} /></FormField>
          <FormField id="bl-kind" label="देयक प्रकार" required>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5" role="radiogroup">
              {KINDS.map((k) => (
                <button key={k.value} type="button" role="radio" aria-checked={v.kind === k.value} onClick={() => form.setField('kind', k.value)} className={cn('h-8 rounded-md px-4 text-sm font-medium', v.kind === k.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800')}>{k.label}</button>
              ))}
            </div>
          </FormField>
          <FormField id="bl-sec" label="अनामत (%)" error={form.errors.securityPct} hint={security ? `= ${rs(security)}` : undefined}><Input id="bl-sec" inputMode="decimal" value={v.securityPct} error={form.errors.securityPct} onChange={(e) => form.setField('securityPct', dec(e.target.value))} /></FormField>
          {DED.map(([k, l]) => (
            <FormField key={k} id={`bl-${k}`} label={`${l} (₹)`} error={form.errors[k]}><Input id={`bl-${k}`} inputMode="decimal" value={v[k]} error={form.errors[k]} onChange={(e) => form.setField(k, dec(e.target.value))} /></FormField>
          ))}
          <div className="grid grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:col-span-2">
            <div><p className="text-xs text-slate-500">या देयकाची रक्कम</p><p className="font-semibold tabular-nums text-slate-900">{rs(gross)}</p></div>
            <div><p className="text-xs text-slate-500">एकूण कपात</p><p className="font-semibold tabular-nums text-slate-900">{rs(deductions)}</p></div>
            <div><p className="text-xs text-slate-500">निव्वळ देय</p><p className={cn('font-semibold tabular-nums', net < 0 ? 'text-rose-700' : 'text-emerald-700')}>{net < 0 ? `−${rs(-net)}` : rs(net)}</p></div>
          </div>
          <p className="-mt-2 text-xs text-slate-500 sm:col-span-2">रक्कम देयक दिनांकापर्यंतच्या मोजमापावरून साठवताना पुन्हा मोजली जाते.</p>
          <FormField id="bl-v" label="अदा प्रमाणक (नमुना १२, ऐच्छिक)" className="sm:col-span-2"><Select id="bl-v" options={vouchers} value={v.voucherId} placeholder={vouchers.length ? 'प्रमाणक निवडा' : "'कामाचे देयक' प्रकारचे प्रमाणक नाही"} onChange={(x) => form.setField('voucherId', x ? String(x) : '')} /></FormField>
          <FormField id="bl-rem" label="शेरा" className="sm:col-span-2"><Input id="bl-rem" value={v.remarks} maxLength={255} onChange={(e) => form.setField('remarks', e.target.value)} /></FormField>
        </form>
      </Drawer>
    </>
  );
}

export default function N20BillsPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
