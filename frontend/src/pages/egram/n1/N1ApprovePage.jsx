import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import { apiError } from '../../../api/client';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Badge, Button, Card, Checkbox, EmptyState, FormField, Input, Modal, Select, Skeleton, Tabs, Textarea } from '../../../components/ui';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { dmy, rs, useFinancialYears } from '../../../utils/egramPrint';

const MODULE = 'legacy-8';
const TABS = [
  { key: 'all', label: 'सर्व' },
  { key: 'draft', label: 'प्रमाणित करायच्या' },
  { key: 'approved', label: 'प्रमाणित' },
  { key: 'rejected', label: 'फेटाळलेल्या' },
];
const today = () => new Date().toISOString().slice(0, 10);
const EMPTY = { meetingDate: today(), meetingResolutionNo: '', meetingRemark: '', sabhaDate: today(), sabhaResolutionNo: '', sabhaRemark: '' };

/** The two resolutions a line was certified with; parts the old system left blank are skipped. */
function Resolutions({ r }) {
  const part = (label, no, date) => (no || date ? `${label}${no ? ` ठराव क्र. ${no}` : ''}${date ? ` (${dmy(date)})` : ''}` : null);
  const parts = [part('मासिक सभा', r.meetingResolutionNo, r.meetingDate), part('ग्रामसभा', r.sabhaResolutionNo, r.sabhaDate)].filter(Boolean);
  return parts.length ? parts.join(' · ') : '—';
}

/** अंदाजपत्रक माहिती प्रमाणित — certify draft lines with the monthly-meeting and gram-sabha resolutions. */
function Screen() {
  const { can } = useAuth();
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n1(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [fy, setFy] = useState('');
  const [tab, setTab] = useState('all'); // like the old page: every line, every year, in entry order
  const [rows, setRows] = useState(null);
  const [sel, setSel] = useState([]);
  const [mode, setMode] = useState(null); // approve | reject
  const [v, setV] = useState(EMPTY);
  const [remark, setRemark] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setRows(null);
    try {
      // every matching line, 1000 at a time (the server's page limit)
      const out = [];
      for (let page = 1; ; page += 1) {
        const r = await api.list({ financialYearId: fy || undefined, lineStatus: tab === 'all' ? undefined : tab, page, limit: 1000 });
        out.push(...r.data);
        if (!r.data.length || out.length >= (r.meta?.filtered ?? 0)) break;
      }
      setRows(out);
      setSel([]);
    } catch (err) {
      showApiError(err);
    }
  }, [api, fy, tab]);
  useEffect(() => { load(); }, [load]);
  const drafts = (rows || []).filter((r) => r.status === 'draft');
  const canPick = tab === 'draft' || tab === 'all';

  const toggle = (id) => setSel((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
  const all = drafts.length > 0 && sel.length === drafts.length;
  const total = (k) => (rows || []).filter((r) => sel.includes(r.id)).reduce((s, r) => s + r[k], 0);

  const approve = async () => {
    setErrors({});
    setBusy(true);
    try {
      const r = await api.approve({ ...v, ids: sel });
      notifySuccess(`${r.approved} नोंदी प्रमाणित केल्या`);
      setMode(null);
      load();
    } catch (err) {
      const e = apiError(err);
      if (e.details?.length) setErrors(Object.fromEntries(e.details.map((d) => [d.field, d.message])));
      else showApiError(err);
    } finally {
      setBusy(false);
    }
  };
  const reject = async () => {
    setBusy(true);
    try {
      const r = await api.reject(sel, remark.trim());
      notifySuccess(`${r.rejected} नोंदी फेटाळल्या`);
      setMode(null);
      setRemark('');
      load();
    } catch (err) {
      showApiError(err);
    } finally {
      setBusy(false);
    }
  };
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));

  return (
    <>
      <PageHeader
        title="अंदाजपत्रक माहिती प्रमाणित"
        subtitle="नमुना क्रमांक १"
        description="मासिक सभा व ग्रामसभेच्या ठरावाने अंदाजपत्रक नोंदी प्रमाणित किंवा फेटाळणे"
        actions={
          canPick && can(MODULE, 'edit') && (
            <>
              <Button variant="secondary" icon={XCircle} disabled={!sel.length} onClick={() => setMode('reject')}>फेटाळणे ({sel.length})</Button>
              <Button variant="success" icon={CheckCircle2} disabled={!sel.length} onClick={() => { setErrors({}); setMode('approve'); }}>प्रमाणित करा ({sel.length})</Button>
            </>
          )
        }
      />
      <Card className="mb-5 flex flex-wrap items-end gap-4 p-5">
        <FormField id="ap-fy" label="आर्थिक वर्ष" className="w-full sm:w-44"><Select id="ap-fy" options={years} value={fy} placeholder="सर्व वर्षे" onChange={(x) => setFy(x ? String(x) : '')} /></FormField>
        <Tabs tabs={TABS} value={tab} onChange={setTab} />
      </Card>

      {!rows ? (
        <Skeleton className="h-64 w-full" />
      ) : rows.length === 0 ? (
        <EmptyState title={tab === 'all' ? 'अंदाजपत्रक नोंदी नाहीत' : tab === 'draft' ? 'प्रमाणित करायच्या नोंदी नाहीत' : tab === 'approved' ? 'प्रमाणित नोंदी नाहीत' : 'फेटाळलेल्या नोंदी नाहीत'} description={tab === 'draft' || tab === 'all' ? 'आधी "अंदाजपत्रक माहिती" मध्ये नोंदी जोडा.' : undefined} />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  {canPick && <th className="w-10 px-3 py-2.5">{drafts.length > 0 && <Checkbox checked={all} indeterminate={sel.length > 0 && !all} onChange={() => setSel(all ? [] : drafts.map((r) => r.id))} aria-label="सर्व प्रमाणित करायच्या नोंदी निवडा" />}</th>}
                  <th className="w-12 px-3 py-2.5 font-medium">अ.क्र.</th>
                  <th className="px-3 py-2.5 font-medium">आर्थिक वर्ष</th>
                  <th className="px-3 py-2.5 font-medium">जमा / खर्च</th>
                  <th className="px-3 py-2.5 font-medium">फंडाचे नाव</th>
                  <th className="px-3 py-2.5 font-medium">मुख्यलेखा शीर्षक</th>
                  <th className="px-3 py-2.5 font-medium">खाते नाव</th>
                  <th className="px-3 py-2.5 text-right font-medium">सुरुवातीची शिल्लक</th>
                  <th className="px-3 py-2.5 text-right font-medium">गतपूर्व वर्ष</th>
                  <th className="px-3 py-2.5 text-right font-medium">मागील वर्ष</th>
                  <th className="px-3 py-2.5 text-right font-medium">पंचायतीची अंदाजित</th>
                  <th className="px-3 py-2.5 text-right font-medium">मंजूर अंदाजित</th>
                  {tab !== 'draft' && <th className="px-3 py-2.5 font-medium">{tab === 'approved' ? 'ठराव' : tab === 'rejected' ? 'कारण' : 'स्थिती / ठराव'}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r, i) => (
                  <tr key={r.id} className={sel.includes(r.id) ? 'bg-blue-50/40' : ''}>
                    {canPick && <td className="px-3 py-2">{r.status === 'draft' && <Checkbox checked={sel.includes(r.id)} onChange={() => toggle(r.id)} aria-label="नोंद निवडा" />}</td>}
                    <td className="px-3 py-2 text-slate-500 tabular-nums">{i + 1}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{r.financialYear}</td>
                    <td className="px-3 py-2"><Badge tone={r.kind === 'jama' ? 'success' : 'warning'}>{r.kindLabel}</Badge></td>
                    <td className="px-3 py-2">{r.fund}</td>
                    <td className="px-3 py-2">{r.mukhya || '—'}</td>
                    <td className="px-3 py-2 font-medium text-slate-900">{r.account}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{rs(r.openingBalance)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{rs(r.prev2Actual)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{rs(r.prevActual)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{rs(r.panchayatEstimate)}</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{rs(r.approvedEstimate)}</td>
                    {tab === 'approved' && <td className="px-3 py-2 text-xs text-slate-600"><Resolutions r={r} /></td>}
                    {tab === 'rejected' && <td className="px-3 py-2 text-xs text-rose-700">{r.meetingRemark || 'रद्द करण्यात आला आहे'}</td>}
                    {tab === 'all' && (
                      <td className="px-3 py-2 text-xs">
                        {r.status === 'approved' ? (
                          <><Badge tone="success">प्रमाणित</Badge><div className="mt-1 text-slate-600"><Resolutions r={r} /></div></>
                        ) : r.status === 'rejected' ? (
                          <><Badge tone="danger">रद्द करण्यात आला आहे</Badge>{r.meetingRemark && <div className="mt-1 text-rose-700">{r.meetingRemark}</div>}</>
                        ) : (
                          <Badge tone="warning">प्रमाणित करायची</Badge>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
              {canPick && sel.length > 0 && (
                <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-900">
                  <tr><td colSpan={7} className="px-3 py-3">निवडलेल्या {sel.length} नोंदी — एकूण</td><td className="px-3 py-3 text-right tabular-nums">{rs(total('openingBalance'))}</td><td className="px-3 py-3 text-right tabular-nums">{rs(total('prev2Actual'))}</td><td className="px-3 py-3 text-right tabular-nums">{rs(total('prevActual'))}</td><td className="px-3 py-3 text-right tabular-nums">{rs(total('panchayatEstimate'))}</td><td className="px-3 py-3 text-right tabular-nums">{rs(total('approvedEstimate'))}</td></tr>
                </tfoot>
              )}
            </table>
          </div>
        </Card>
      )}

      <Modal
        open={mode === 'approve'}
        onClose={() => setMode(null)}
        title={`${sel.length} नोंदी प्रमाणित करायच्या?`}
        description="एकूण मंजूर अंदाजित रक्कम: "
        width="max-w-2xl"
        footer={<><Button variant="secondary" onClick={() => setMode(null)}>रद्द करा</Button><Button variant="success" loading={busy} onClick={approve}>प्रमाणित करा</Button></>}
      >
        <p className="-mt-2 mb-4 text-sm text-slate-600">एकूण मंजूर अंदाजित रक्कम: <b className="text-slate-900">{rs(total('approvedEstimate'))}</b>. प्रमाणित केल्यावर या नोंदी बदलता येणार नाहीत.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="ap-md" label="ग्रामपंचायत मासिक सभा दिनांक" required error={errors.meetingDate}><Input id="ap-md" type="date" value={v.meetingDate} error={errors.meetingDate} onChange={set('meetingDate')} /></FormField>
          <FormField id="ap-mr" label="मासिक सभा ठराव क्रमांक" required error={errors.meetingResolutionNo}><Input id="ap-mr" data-autofocus value={v.meetingResolutionNo} error={errors.meetingResolutionNo} maxLength={60} onChange={set('meetingResolutionNo')} /></FormField>
          <FormField id="ap-mm" label="शेरा" className="sm:col-span-2"><Input id="ap-mm" value={v.meetingRemark} maxLength={255} onChange={set('meetingRemark')} /></FormField>
          <FormField id="ap-sd" label="ग्रामपंचायत ग्रामसभा दिनांक" required error={errors.sabhaDate}><Input id="ap-sd" type="date" value={v.sabhaDate} error={errors.sabhaDate} onChange={set('sabhaDate')} /></FormField>
          <FormField id="ap-sr" label="ग्रामसभा ठराव क्रमांक" required error={errors.sabhaResolutionNo}><Input id="ap-sr" value={v.sabhaResolutionNo} error={errors.sabhaResolutionNo} maxLength={60} onChange={set('sabhaResolutionNo')} /></FormField>
          <FormField id="ap-sm" label="शेरा" className="sm:col-span-2"><Input id="ap-sm" value={v.sabhaRemark} maxLength={255} onChange={set('sabhaRemark')} /></FormField>
        </div>
      </Modal>

      <Modal
        open={mode === 'reject'}
        onClose={() => setMode(null)}
        title={`${sel.length} नोंदी फेटाळायच्या?`}
        description="फेटाळलेली नोंद बदलून पुन्हा प्रमाणित करता येते."
        footer={<><Button variant="secondary" onClick={() => setMode(null)}>नाही</Button><Button variant="danger" loading={busy} disabled={remark.trim().length < 3} onClick={reject}>फेटाळणे</Button></>}
      >
        <FormField id="ap-rej" label="फेटाळण्याचे कारण" required><Textarea id="ap-rej" data-autofocus rows={3} maxLength={255} value={remark} onChange={(e) => setRemark(e.target.value)} /></FormField>
      </Modal>
    </>
  );
}

export default function N1ApprovePage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
