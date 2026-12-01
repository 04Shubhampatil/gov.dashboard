import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Printer } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp, gpPath } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import RowActions from '../../../components/RowActions';
import { Badge, Button, Card, Drawer, EmptyState, FormField, Input, Select, Skeleton } from '../../../components/ui';
import cn from '../../../components/ui/cn';
import useForm from '../../../utils/useForm';
import useCrud from '../../../utils/useCrud';
import { exportExcel } from '../../../utils/excel';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { dmy, esc, printDocument, rs, useFinancialYears } from '../../../utils/egramPrint';
import { num, td, th, today } from '../n5/shared';

const MODULE = 'legacy-44';
const FORM_ID = 'n14-form';
const DIRS = [
  { value: 'in', label: 'प्राप्त / खरेदी' },
  { value: 'out', label: 'वापर' },
];
const EMPTY = { id: 0, entryDate: '', direction: 'in', stampTypeId: '', quantity: '', voucherId: '', letterNo: '', party: '', remarks: '' };
const s = (v) => (v === null || v === undefined ? '' : String(v));
const HEADERS = ['दिनांक', 'तपशील', 'तिकीट प्रकार', 'संख्या', 'दर', 'प्राप्त किंमत', 'वापर किंमत', 'शिल्लक', 'पत्र क्र. / प्रमाणक', 'शेरा'];
const cells = (e) => [dmy(e.entryDate), `${e.directionLabel} — ${e.party || ''}`, e.stampType, e.quantity, e.rate, e.direction === 'in' ? e.amount : '', e.direction === 'out' ? e.amount : '', e.balance, e.voucherNo ? `व्हा. ${e.voucherNo}` : e.letterNo || '', e.remarks || ''];

function printHtml(d, gp) {
  const row = (c, cls = '') => `<tr${cls}>${c.map((x, k) => `<td${[3, 4, 5, 6, 7].includes(k) ? ' class="n"' : ''}>${esc(typeof x === 'number' && k >= 4 ? rs(x) : x)}</td>`).join('')}</tr>`;
  const body = [row(['', 'प्रारंभीची शिल्लक', '', '', '', '', '', d.opening, '', ''], ' class="tot"'), ...d.entries.map((e) => row(cells(e))), row(['', 'एकूण / अखेरची शिल्लक', '', '', '', d.totals.in, d.totals.out, d.totals.closing, '', ''], ' class="tot"')].join('');
  return `<div class="doc"><h1>नमुना क्रमांक १४</h1><h2>मुद्रांक हिशेब नोंदवही</h2>
<p class="sub">${esc(gpPath(gp))} · आर्थिक वर्ष ${esc(d.financialYear)}</p>
<table><thead><tr>${HEADERS.map((h, k) => `<th${[3, 4, 5, 6, 7].includes(k) ? ' class="n"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>
<div class="sign"><span>सरपंच</span><span>ग्रामसेवक / ग्रामविकास अधिकारी</span></div></div>`;
}

/** मुद्रांक हिशेब नोंदवही — नमुना १४ stamp register: entry and ledger. */
function Screen() {
  const { can } = useAuth();
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n14(gp.id), [gp.id]);
  const typesApi = useMemo(() => egramApi.master(gp.id, 'n14-stamp-types'), [gp.id]);
  const years = useFinancialYears();
  const [fyId, setFyId] = useState('');
  const [data, setData] = useState(null);
  const [types, setTypes] = useState([]);
  const [vouchers, setVouchers] = useState([]);
  const [open, setOpen] = useState(false);
  const crud = useCrud(api, (r) => `${dmy(r.entryDate)} ${r.directionLabel} ${r.quantity} × ${r.stampType}`);
  const form = useForm(EMPTY, { entryDate: { required: true }, stampTypeId: { required: true }, quantity: { required: true } });
  const v = form.values;

  useEffect(() => {
    const cur = years.find((y) => y.isCurrent) || years[0];
    if (cur && !fyId) setFyId(String(cur.value));
  }, [years, fyId]);
  const load = useCallback(() => {
    if (!fyId) return;
    api.ledger({ financialYearId: fyId }).then(setData).catch((e) => { setData(null); showApiError(e); });
  }, [api, fyId]);
  useEffect(() => { load(); }, [load, crud.reloadKey]);
  useEffect(() => {
    typesApi.options().then((l) => setTypes(l.map((t) => ({ value: t.id, label: t.label, denomination: t.denomination })))).catch(() => setTypes([]));
  }, [typesApi]);
  useEffect(() => {
    if (!open || !fyId) return;
    api.vouchers({ financialYearId: fyId }).then(setVouchers).catch(() => setVouchers([]));
  }, [open, api, fyId]);

  const openAdd = (direction) => {
    form.reset({ ...EMPTY, direction, entryDate: today() });
    setOpen(true);
  };
  const openEdit = async (row) => {
    try {
      const d = await api.get(row.id);
      form.reset(Object.fromEntries(Object.keys(EMPTY).map((k) => [k, k === 'id' ? d.id : s(d[k])])));
      setOpen(true);
    } catch (err) {
      showApiError(err);
    }
  };
  const save = async () => {
    if (!form.validate()) return;
    const body = {
      entryDate: v.entryDate, direction: v.direction, stampTypeId: Number(v.stampTypeId), quantity: Number(v.quantity),
      voucherId: v.direction === 'in' && v.voucherId ? Number(v.voucherId) : null, letterNo: v.letterNo || null, party: v.party || null, remarks: v.remarks || null,
    };
    const done = await form.submit(() => (v.id ? api.update(v.id, body) : api.create(body)));
    if (done) {
      notifySuccess(v.id ? 'मुद्रांक नोंद अद्ययावत केली' : 'मुद्रांक नोंद जोडली');
      setOpen(false);
      crud.reload();
    }
  };
  const rate = types.find((t) => String(t.value) === v.stampTypeId)?.denomination || 0;
  const stockOf = (id) => data?.summary.find((k) => String(k.id) === String(id))?.closingQty ?? 0;
  const print = () => { try { printDocument(`नमुना १४ ${data.financialYear}`, printHtml(data, gp), { landscape: true }); } catch (e) { showApiError(e); } };
  const excel = () => exportExcel('नमुना १४ मुद्रांक हिशेब', HEADERS, [['', 'प्रारंभीची शिल्लक', '', '', '', '', '', data.opening, '', ''], ...data.entries.map(cells), ['', 'एकूण', '', '', '', data.totals.in, data.totals.out, data.totals.closing, '', '']]);

  return (
    <>
      <PageHeader
        title="मुद्रांक हिशेब नोंदवही"
        subtitle="नमुना क्रमांक १४"
        description="प्राप्त / खरेदी केलेली व वापरलेली तिकिटे; शिल्लक आपोआप. तिकीट प्रकार 'तिकिटांची नोंदणी' मध्ये भरा."
        actions={
          <>
            {data?.entries?.length > 0 && <Button variant="secondary" onClick={excel}>Excel</Button>}
            {data?.entries?.length > 0 && <Button variant="secondary" icon={Printer} onClick={print}>प्रिंट</Button>}
            {can(MODULE, 'create') && <Button variant="secondary" icon={Plus} onClick={() => openAdd('out')}>वापर नोंद</Button>}
            {can(MODULE, 'create') && <Button icon={Plus} onClick={() => openAdd('in')}>प्राप्त नोंद</Button>}
          </>
        }
      />
      <Card className="mb-5 flex flex-wrap items-end gap-4 p-5">
        <FormField id="n14-fy" label="आर्थिक वर्ष" required className="w-full sm:w-56"><Select id="n14-fy" options={years} value={fyId} isClearable={false} onChange={(x) => setFyId(x ? String(x) : '')} /></FormField>
      </Card>
      {!data ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <>
          <div className="mb-5 grid gap-3 sm:grid-cols-4">
            {[['प्रारंभीची शिल्लक', data.totals.opening], ['प्राप्त / खरेदी', data.totals.in], ['वापर', data.totals.out], ['अखेरची शिल्लक', data.totals.closing]].map(([l, val]) => (
              <Card key={l} className="p-4"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{l}</p><p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{rs(val)}</p></Card>
            ))}
          </div>
          {data.entries.length === 0 && data.summary.length === 0 ? (
            <EmptyState title="या वर्षात मुद्रांक नोंद नाही" description={types.length ? "'प्राप्त नोंद' ने सुरुवात करा" : "आधी 'तिकिटांची नोंदणी' मध्ये तिकीट प्रकार भरा"} />
          ) : (
            <>
              <Card className="overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1150px] text-sm">
                    <caption className="sr-only">मुद्रांक हिशेब {data.financialYear}</caption>
                    <thead className="bg-slate-50 text-left text-xs text-slate-500">
                      <tr>{HEADERS.map((h, k) => <th key={h} className={th(k >= 3 && k <= 7)}>{h}</th>)}<th className={th(true)}>कृती</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr className="bg-slate-50/60 font-medium text-slate-800"><td className={td} /><td className={td} colSpan={6}>प्रारंभीची शिल्लक</td><td className={num}>{rs(data.opening)}</td><td colSpan={3} /></tr>
                      {data.entries.map((e) => (
                        <tr key={e.id}>
                          <td className={td}>{dmy(e.entryDate)}</td>
                          <td className={td}><Badge tone={e.direction === 'in' ? 'success' : 'warning'}>{e.directionLabel}</Badge> <span className="text-slate-700">{e.party || ''}</span></td>
                          <td className={`${td} font-medium text-slate-900`}>{e.stampType}</td>
                          <td className={num}>{e.quantity}</td>
                          <td className={num}>{rs(e.rate)}</td>
                          <td className={num}>{e.direction === 'in' ? rs(e.amount) : ''}</td>
                          <td className={num}>{e.direction === 'out' ? rs(e.amount) : ''}</td>
                          <td className={`${num} font-semibold text-slate-900`}>{rs(e.balance)}</td>
                          <td className={td}>{e.voucherNo ? `व्हा. ${e.voucherNo}` : e.letterNo || '—'}</td>
                          <td className={`${td} text-slate-600`}>{e.remarks || ''}</td>
                          <td className="px-3 py-1.5 text-right"><RowActions module={MODULE} row={e} onEdit={openEdit} onDelete={crud.remove} /></td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="border-t-2 border-slate-300 bg-slate-100 font-semibold text-slate-900">
                      <tr><td colSpan={5} className="px-3 py-2.5">एकूण / अखेरची शिल्लक</td><td className={num}>{rs(data.totals.in)}</td><td className={num}>{rs(data.totals.out)}</td><td className={num}>{rs(data.totals.closing)}</td><td colSpan={3} /></tr>
                    </tfoot>
                  </table>
                </div>
              </Card>
              {data.summary.length > 0 && (
                <Card className="mt-5 overflow-hidden">
                  <div className="border-b border-slate-200 px-5 py-3 text-sm font-semibold text-slate-800">तिकीट प्रकारानुसार साठा</div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-sm">
                      <caption className="sr-only">साठा</caption>
                      <thead className="bg-slate-50 text-left text-xs text-slate-500">
                        <tr>{['तिकीट प्रकार', 'प्रारंभीची संख्या', 'प्राप्त', 'वापर', 'शिल्लक संख्या', 'शिल्लक किंमत'].map((h, k) => <th key={h} className={th(k > 0)}>{h}</th>)}</tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.summary.map((k) => (
                          <tr key={k.id}>
                            <td className={`${td} font-medium text-slate-900`}>{k.name}</td>
                            <td className={num}>{k.openingQty}</td><td className={num}>{k.inQty}</td><td className={num}>{k.outQty}</td>
                            <td className={`${num} font-semibold text-slate-900`}>{k.closingQty}</td><td className={num}>{rs(k.closing)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              )}
            </>
          )}
        </>
      )}

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        width="max-w-2xl"
        title={v.id ? 'मुद्रांक नोंद — बदल' : v.direction === 'in' ? 'तिकिटे प्राप्त / खरेदी' : 'तिकिटांचा वापर'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>रद्द करा</Button>
            <Button type="submit" form={FORM_ID} loading={form.saving}>साठवा</Button>
          </>
        }
      >
        <form id={FORM_ID} noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="grid gap-5 sm:grid-cols-2">
          <FormField id="m-dir" label="नोंद प्रकार" required>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5" role="radiogroup">
              {DIRS.map((d) => (
                <button key={d.value} type="button" role="radio" aria-checked={v.direction === d.value} onClick={() => { form.setField('direction', d.value); if (d.value === 'out') form.setField('voucherId', ''); }} className={cn('h-8 rounded-md px-4 text-sm font-medium', v.direction === d.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800')}>{d.label}</button>
              ))}
            </div>
          </FormField>
          <FormField id="m-date" label="दिनांक" required error={form.errors.entryDate}><Input id="m-date" type="date" value={v.entryDate} error={form.errors.entryDate} onChange={(e) => form.setField('entryDate', e.target.value)} /></FormField>
          <FormField id="m-type" label="तिकीट प्रकार" required error={form.errors.stampTypeId} hint={v.stampTypeId ? `या वर्षअखेर साठा: ${stockOf(v.stampTypeId)}` : undefined}>
            <Select id="m-type" options={types} value={v.stampTypeId} error={form.errors.stampTypeId} isClearable={false} placeholder={types.length ? undefined : "आधी 'तिकिटांची नोंदणी' भरा"} onChange={(x) => form.setField('stampTypeId', String(x))} />
          </FormField>
          <FormField id="m-qty" label="संख्या" required error={form.errors.quantity} hint={rate && v.quantity ? `किंमत ${rs(rate * Number(v.quantity))}` : undefined}>
            <Input id="m-qty" inputMode="numeric" value={v.quantity} error={form.errors.quantity} onChange={(e) => form.setField('quantity', e.target.value.replace(/\D/g, ''))} />
          </FormField>
          {v.direction === 'in' && (
            <FormField id="m-voucher" label="खरेदी प्रमाणक (नमुना १२)" className="sm:col-span-2" error={form.errors.voucherId}>
              <Select id="m-voucher" options={vouchers} value={v.voucherId} error={form.errors.voucherId} placeholder={vouchers.length ? 'प्रमाणक निवडा (ऐच्छिक)' : "या वर्षी 'मुद्रांक हिशोब' प्रकारचे प्रमाणक नाही"} onChange={(x) => form.setField('voucherId', x ? String(x) : '')} />
            </FormField>
          )}
          <FormField id="m-party" label={v.direction === 'in' ? 'कोणाकडून मिळाले' : 'कोणास पाठविले'} required={v.direction === 'out'} error={form.errors.party}>
            <Input id="m-party" value={v.party} error={form.errors.party} maxLength={150} onChange={(e) => form.setField('party', e.target.value)} />
          </FormField>
          <FormField id="m-letter" label="पत्र / जावक क्रमांक" error={form.errors.letterNo}><Input id="m-letter" value={v.letterNo} maxLength={60} onChange={(e) => form.setField('letterNo', e.target.value)} /></FormField>
          <FormField id="m-remarks" label="शेरा" className="sm:col-span-2" error={form.errors.remarks}><Input id="m-remarks" value={v.remarks} maxLength={255} onChange={(e) => form.setField('remarks', e.target.value)} /></FormField>
        </form>
      </Drawer>
    </>
  );
}

export default function N14RegisterPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
