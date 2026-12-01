import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import { mastersApi } from '../../../api/masters';
import PageHeader from '../../../components/layout/PageHeader';
import DataTable from '../../../components/DataTable';
import RowActions from '../../../components/RowActions';
import RequireGp from '../../../components/egram/RequireGp';
import { Badge, Button, Drawer, FormField, Input, NativeSelect, Select } from '../../../components/ui';
import cn from '../../../components/ui/cn';
import useForm from '../../../utils/useForm';
import useCrud from '../../../utils/useCrud';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { rs, useFinancialYears } from '../../../utils/egramPrint';

const MODULE = 'legacy-7';
const FORM_ID = 'n1-form';
const KINDS = [
  { value: 'jama', label: 'जमा' },
  { value: 'kharch', label: 'खर्च' },
];
const STATUS = [
  { value: 'draft', label: 'प्रमाणित नाही' },
  { value: 'approved', label: 'प्रमाणित' },
  { value: 'rejected', label: 'फेटाळले' },
];
const EMPTY = { id: 0, financialYearId: '', fundId: '', kind: 'jama', mukhyaId: '', upId: '', subAccount: '', accountHeadNo: '', prev2Actual: '', prevActual: '', panchayatEstimate: '', approvedEstimate: '', openingBalance: '', bdoRemark: '' };
const dec = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
const s = (v) => (v === null || v === undefined ? '' : String(v));
const TONE = { draft: 'warning', approved: 'success', rejected: 'danger' };

/** अंदाजपत्रक माहिती — नमुना १ budget lines. */
function Screen() {
  const { can } = useAuth();
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n1(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [funds, setFunds] = useState([]);
  const [mukhya, setMukhya] = useState([]);
  const [ups, setUps] = useState([]);
  const [f, setF] = useState({ financialYearId: '', fundId: '', kind: '', lineStatus: '' });
  const [open, setOpen] = useState(false);
  const [newAcc, setNewAcc] = useState(false);
  const crud = useCrud(api, (r) => r.account);
  const form = useForm(EMPTY, { financialYearId: { required: true }, fundId: { required: true }, mukhyaId: { required: true }, approvedEstimate: { rule: 'decimal' } });
  const v = form.values;

  // no year is pre-selected: the list opens on every year; a new entry starts in the current year
  const curFy = String((years.find((y) => y.isCurrent) || years[0])?.value || '');
  useEffect(() => {
    mastersApi.options('fund-name').then((l) => setFunds(l.map((x) => ({ value: x.id, label: x.name })))).catch(() => {});
  }, []);
  // मुख्य लेखाशीर्ष of the chosen side (and fund)
  useEffect(() => {
    if (!open) return;
    mastersApi.options('mukhya-lekhashirsh', { transactionType: v.kind, fundId: v.fundId || undefined }).then((l) => setMukhya(l.map((x) => ({ value: x.id, label: x.name })))).catch(() => setMukhya([]));
  }, [open, v.kind, v.fundId]);
  // उप लेखाशीर्ष under the chosen मुख्य
  useEffect(() => {
    if (!open || !v.mukhyaId) {
      setUps([]);
      return;
    }
    mastersApi.options('up-lekhashirsh', { transactionType: v.kind, mukhyaId: v.mukhyaId }).then((l) => setUps(l.map((x) => ({ value: x.id, label: x.accountHeadNo ? `${x.name} (${x.accountHeadNo})` : x.name })))).catch(() => setUps([]));
  }, [open, v.kind, v.mukhyaId]);

  const openAdd = () => {
    setNewAcc(false);
    form.reset({ ...EMPTY, financialYearId: f.financialYearId || curFy, fundId: f.fundId || (funds.length === 1 ? String(funds[0].value) : ''), kind: f.kind || 'jama' });
    setOpen(true);
  };
  const openEdit = async (row) => {
    try {
      const d = await api.get(row.id);
      setNewAcc(d.isNewAccount);
      form.reset(Object.fromEntries(Object.keys(EMPTY).map((k) => [k, k === 'id' ? d.id : s(d[k])])));
      setOpen(true);
    } catch (err) {
      showApiError(err);
    }
  };
  const save = async () => {
    if (!form.validate()) return;
    const body = {
      financialYearId: Number(v.financialYearId), fundId: Number(v.fundId), kind: v.kind, mukhyaId: Number(v.mukhyaId),
      upId: newAcc ? null : v.upId || null, subAccount: newAcc ? v.subAccount || null : null, accountHeadNo: newAcc ? v.accountHeadNo || null : null,
      prev2Actual: Number(v.prev2Actual) || 0, prevActual: Number(v.prevActual) || 0, panchayatEstimate: Number(v.panchayatEstimate) || 0, approvedEstimate: Number(v.approvedEstimate) || 0, openingBalance: Number(v.openingBalance) || 0,
      bdoRemark: v.bdoRemark || null,
    };
    const done = await form.submit(() => (v.id ? api.update(v.id, body) : api.create(body)));
    if (done) {
      notifySuccess(v.id ? 'अंदाजपत्रक नोंद अद्ययावत केली' : 'अंदाजपत्रक नोंद जोडली');
      setOpen(false);
      crud.reload();
    }
  };

  const columns = [
    { header: 'अ.क्र.', serial: true, className: 'w-14' },
    { header: 'जमा / खर्च', key: 'kindLabel', sortKey: 'kind' },
    { header: 'फंडाचे नाव', key: 'fund', sortKey: 'fund' },
    { header: 'मुख्यलेखा शीर्षक', key: 'mukhya', sortKey: 'mukhya' },
    { header: 'उप लेखाशीर्ष / पोटखाते', key: 'account', sortKey: 'account', render: (r) => <span className="font-medium text-slate-900">{r.account}{r.isNewAccount && <Badge className="ml-1.5">नवीन</Badge>}</span> },
    { header: 'गतपूर्व वर्ष', key: 'prev2Actual', align: 'right', render: (r) => rs(r.prev2Actual) },
    { header: 'मागील वर्ष', key: 'prevActual', align: 'right', render: (r) => rs(r.prevActual) },
    { header: 'पंचायतीची अंदाजित', key: 'panchayatEstimate', align: 'right', render: (r) => rs(r.panchayatEstimate) },
    { header: 'मंजूर अंदाजित', key: 'approvedEstimate', sortKey: 'approvedEstimate', align: 'right', render: (r) => <b className="tabular-nums">{rs(r.approvedEstimate)}</b> },
    { header: 'प्रत्यक्ष (चालू)', key: 'actual', align: 'right', render: (r) => (r.actual === null ? '—' : rs(r.actual)) },
    { header: 'स्थिती', key: 'status', sortKey: 'status', render: (r) => <Badge tone={TONE[r.status]}>{r.statusLabel}</Badge>, excel: (r) => r.statusLabel },
    { header: 'कृती', export: false, align: 'right', render: (r) => <RowActions module={MODULE} row={r} onEdit={r.status === 'approved' ? undefined : openEdit} onDelete={r.status === 'approved' ? undefined : crud.remove} /> },
  ];
  const set = (k) => (x) => setF((o) => ({ ...o, [k]: x ? String(x) : '' }));

  return (
    <>
      <PageHeader title="अंदाजपत्रक माहिती" subtitle="नमुना क्रमांक १" description="खात्यानुसार जमा व खर्चाचे वार्षिक अंदाजपत्रक; 'प्रत्यक्ष' स्तंभ चालू वर्षातील पावत्या / प्रमाणकांवरून येतो" actions={can(MODULE, 'create') && <Button icon={Plus} onClick={openAdd}>नोंद जोडा</Button>} />
      {(
        <DataTable
          columns={columns}
          fetcher={api.list}
          params={f}
          reloadKey={crud.reloadKey}
          excelName="नमुना १ अंदाजपत्रक"
          caption="Budget"
          searchPlaceholder="लेखाशीर्ष, खाते…"
          emptyTitle="या वर्षासाठी अंदाजपत्रक नोंदी नाहीत"
          emptyAction={can(MODULE, 'create') && <Button icon={Plus} variant="secondary" onClick={openAdd}>नोंद जोडा</Button>}
          filters={
            <>
              <Select className="w-full sm:w-36" aria-label="आर्थिक वर्ष" options={years} value={f.financialYearId} placeholder="सर्व वर्षे" onChange={set('financialYearId')} />
              <Select className="w-full sm:w-48" aria-label="फंड" placeholder="सर्व फंड" options={funds} value={f.fundId} onChange={set('fundId')} />
              <Select className="w-full sm:w-32" aria-label="जमा / खर्च" placeholder="जमा व खर्च" options={KINDS} value={f.kind} onChange={set('kind')} />
              <Select className="w-full sm:w-40" aria-label="स्थिती" placeholder="सर्व स्थिती" options={STATUS} value={f.lineStatus} onChange={set('lineStatus')} />
            </>
          }
        />
      )}

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        width="max-w-2xl"
        title={v.id ? 'अंदाजपत्रक नोंद — बदल' : 'नवीन अंदाजपत्रक नोंद'}
        description="बदल केल्यास नोंद पुन्हा प्रमाणित करावी लागते"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>रद्द करा</Button>
            <Button type="submit" form={FORM_ID} loading={form.saving}>साठवा</Button>
          </>
        }
      >
        <form id={FORM_ID} noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="grid gap-5 sm:grid-cols-2">
          <FormField id="b-kind" label="जमा / खर्च" required>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5" role="radiogroup">
              {KINDS.map((k) => (
                <button key={k.value} type="button" role="radio" aria-checked={v.kind === k.value} disabled={Boolean(v.id)} onClick={() => { form.setField('kind', k.value); form.setField('mukhyaId', ''); form.setField('upId', ''); }} className={cn('h-8 rounded-md px-5 text-sm font-medium', v.kind === k.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800')}>{k.label}</button>
              ))}
            </div>
          </FormField>
          <FormField id="b-fy" label="आर्थिक वर्ष" required error={form.errors.financialYearId}><Select id="b-fy" options={years} value={v.financialYearId} error={form.errors.financialYearId} isClearable={false} isDisabled={Boolean(v.id)} onChange={(x) => form.setField('financialYearId', String(x))} /></FormField>
          <FormField id="b-fund" label="फंडाचे नाव" required error={form.errors.fundId}><Select id="b-fund" options={funds} value={v.fundId} error={form.errors.fundId} isClearable={false} onChange={(x) => { form.setField('fundId', String(x)); form.setField('mukhyaId', ''); form.setField('upId', ''); }} /></FormField>
          <FormField id="b-mk" label="मुख्य लेखाशीर्ष" required error={form.errors.mukhyaId}><Select id="b-mk" options={mukhya} value={v.mukhyaId} error={form.errors.mukhyaId} isClearable={false} placeholder={mukhya.length ? undefined : 'या प्रकाराचे मुख्य लेखाशीर्ष नाही'} onChange={(x) => { form.setField('mukhyaId', String(x)); form.setField('upId', ''); }} /></FormField>
          <div className="sm:col-span-2">
            <div className="mb-2 inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5" role="radiogroup" aria-label="खाते प्रकार">
              {[[false, 'उप लेखाशीर्ष (पोटखाते)'], [true, 'नवीन खाते']].map(([val, text]) => (
                <button key={text} type="button" role="radio" aria-checked={newAcc === val} onClick={() => setNewAcc(val)} className={cn('h-8 rounded-md px-4 text-sm font-medium', newAcc === val ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800')}>{text}</button>
              ))}
            </div>
            {newAcc ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField id="b-sub" label="पोटखाते नाव" required error={form.errors.subAccount}><Input id="b-sub" value={v.subAccount} error={form.errors.subAccount} maxLength={150} onChange={(e) => form.setField('subAccount', e.target.value)} /></FormField>
                <FormField id="b-head" label="अकौंट हेड नंबर"><Input id="b-head" value={v.accountHeadNo} maxLength={50} onChange={(e) => form.setField('accountHeadNo', e.target.value)} /></FormField>
              </div>
            ) : (
              <FormField id="b-up" label="उप लेखाशीर्ष" required error={form.errors.upId}><Select id="b-up" options={ups} value={v.upId} error={form.errors.upId} isClearable={false} placeholder={v.mukhyaId ? (ups.length ? undefined : 'या मुख्य लेखाशीर्षाखाली उप लेखाशीर्ष नाही') : 'आधी मुख्य लेखाशीर्ष निवडा'} onChange={(x) => form.setField('upId', String(x))} /></FormField>
            )}
          </div>
          {[
            ['prev2Actual', v.kind === 'jama' ? 'गतपूर्व वर्षात मिळालेली प्रत्यक्ष रक्कम' : 'गतपूर्व वर्षातील प्रत्यक्ष खर्च'],
            ['prevActual', v.kind === 'jama' ? 'मागील वर्षी मिळालेली प्रत्यक्ष रक्कम' : 'मागील वर्षीचा प्रत्यक्ष खर्च'],
            ['panchayatEstimate', v.kind === 'jama' ? 'चालू वर्षासाठी पंचायतीची अंदाजित प्राप्ती' : 'चालू वर्षासाठी पंचायतीची अंदाजित खर्च रक्कम'],
            ['approvedEstimate', v.kind === 'jama' ? 'चालू वर्षासाठी मंजूर केलेली अंदाजित रक्कम' : 'चालू वर्षासाठी मंजूर केलेली अंदाजित खर्च रक्कम'],
            ['openingBalance', 'वर्षाची सुरुवातीची शिल्लक'],
          ].map(([k, l]) => (
            <FormField key={k} id={`b-${k}`} label={`${l} (₹)`} error={form.errors[k]}><Input id={`b-${k}`} inputMode="decimal" value={v[k]} error={form.errors[k]} onChange={(e) => form.setField(k, dec(e.target.value))} /></FormField>
          ))}
          <FormField id="b-bdo" label="गट विकास अधिकारी शेरा"><Input id="b-bdo" value={v.bdoRemark} maxLength={255} onChange={(e) => form.setField('bdoRemark', e.target.value)} /></FormField>
          {v.kind === 'kharch' && Number(v.approvedEstimate) > 0 && (
            <p className="text-xs text-slate-500 sm:col-span-2">
              मंजूर रकमेवर राखीव: अपंग कल्याण ५% = {rs(Number(v.approvedEstimate) * 0.05)} · मागासवर्ग १५% = {rs(Number(v.approvedEstimate) * 0.15)} · महिला व बालकल्याण १०% = {rs(Number(v.approvedEstimate) * 0.1)} · डी.व्ही.डी.एफ. ०.२५% = {rs(Number(v.approvedEstimate) * 0.0025)}
            </p>
          )}
        </form>
      </Drawer>
    </>
  );
}

export default function N1BudgetPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
