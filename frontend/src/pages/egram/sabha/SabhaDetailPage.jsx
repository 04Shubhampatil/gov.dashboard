import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, FileText, Pencil, Plus, Printer, Trash2, UserPlus, XCircle } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Badge, Button, Card, Checkbox, EmptyState, FormField, IconButton, Input, Skeleton, Tabs, Textarea } from '../../../components/ui';
import useForm from '../../../utils/useForm';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { dmy, esc, gpHead, printDocument } from '../../../utils/egramPrint';
import { SabhaForm, SABHA_STATUS } from './SabhaPage';

const lines = (s) => String(s || '').split('\n').map((x) => x.trim()).filter(Boolean);
const list = (s) => `<ol style="line-height:1.9">${lines(s).map((x) => `<li>${esc(x.replace(/^[\d०-९]+[.)]\s*/, ''))}</li>`).join('')}</ol>`;
const SIGN = '<div class="sign"><span class="stamp">ग्रामपंचायत शिक्का</span><span>सरपंच</span><span>ग्रामसेवक / सचिव</span></div>';

function noticeHtml(gp, s) {
  return `<div class="doc">${gpHead(gp, `${s.typeLabel} — सभेची नोटीस`)}
    <p style="line-height:1.9">सर्व संबंधितांना कळविण्यात येते की, ${esc(gp.nameMr || gp.nameEn)} ग्रामपंचायतीची <b>${esc(s.typeLabel)}</b> दिनांक <b>${dmy(s.date)}</b> रोजी ${s.time ? `<b>${esc(s.time)}</b> वाजता ` : ''}${s.venue ? `<b>${esc(s.venue)}</b> येथे ` : ''}आयोजित केली आहे. तरी सभेस वेळेवर उपस्थित राहावे.</p>
    <p><b>विषय: ${esc(s.title)}</b></p>${lines(s.agenda).length ? `<p>सभेपुढील विषय:</p>${list(s.agenda)}` : ''}${SIGN}</div>`;
}
function minutesHtml(gp, s) {
  return `<div class="doc">${gpHead(gp, `${s.typeLabel} — कार्यवृत्त`, `${dmy(s.date)}${s.venue ? ` · ${s.venue}` : ''}`)}
    <p><b>विषय: ${esc(s.title)}</b></p>${lines(s.agenda).length ? `<p>सभेपुढील विषय:</p>${list(s.agenda)}` : ''}
    ${s.attendance.length ? `<p><b>उपस्थिती (${s.attendanceSummary.present} / ${s.attendanceSummary.total})</b></p><table><thead><tr><th>अ.क्र.</th><th>नाव</th><th>हुद्दा</th><th>उपस्थिती</th><th>सही</th></tr></thead><tbody>${s.attendance.map((a, i) => `<tr><td>${i + 1}</td><td>${esc(a.name)}</td><td>${esc(a.designation || '')}</td><td>${a.isPresent ? 'हजर' : 'गैरहजर'}</td><td></td></tr>`).join('')}</tbody></table>` : ''}
    ${s.resolutions.map((r) => `<div style="margin-top:14px;page-break-inside:avoid"><b>ठराव क्र. ${esc(r.tharavNo)}: ${esc(r.subject)}</b><p style="white-space:pre-line;line-height:1.8;margin:4px 0">${esc(r.description || '')}</p><div class="meta"><span>सूचक: <b>${esc(r.proposer || '—')}</b></span><span>अनुमोदक: <b>${esc(r.seconder || '—')}</b></span><span>निर्णय: <b>${esc(r.statusLabel)}</b></span>${r.votesFor !== null ? `<span>बाजूने ${r.votesFor} / विरुद्ध ${r.votesAgainst ?? 0}</span>` : ''}</div></div>`).join('')}
    ${s.minutes ? `<p><b>कार्यवृत्त</b></p><p style="white-space:pre-line;line-height:1.8">${esc(s.minutes)}</p>` : ''}${SIGN}</div>`;
}
const print = (title, html) => {
  try {
    printDocument(title, html);
  } catch (e) {
    showApiError(e);
  }
};

function Attendance({ s, api, canEdit, onChange }) {
  const start = () => (s.attendance.length ? s.attendance : s.suggestedMembers.map((m) => ({ ...m, isPresent: false }))).map(({ name, designation, isPresent }) => ({ name, designation: designation || '', isPresent }));
  const [rows, setRows] = useState(start);
  const [busy, setBusy] = useState(false);
  useEffect(() => setRows(start()), [s]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (i, patch) => setRows((l) => l.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const save = async () => {
    setBusy(true);
    try {
      onChange(await api.attendance(s.id, rows.filter((r) => r.name.trim())));
      notifySuccess('उपस्थिती जतन केली');
    } catch (e) {
      showApiError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="p-5">
      {!s.attendance.length && rows.length > 0 && <p className="mb-3 text-sm text-slate-500">"सदस्य माहिती" मधील नावे दाखवली आहेत; हजर असलेल्यांवर खूण करून साठवा.</p>}
      {rows.length === 0 && <EmptyState title="उपस्थिती नोंदवलेली नाही" description="सदस्य माहिती भरल्यास नावे आपोआप येतात." className="py-8" />}
      <ul className="space-y-2">
        {rows.map((r, i) => (
          <li key={i} className="flex flex-wrap items-center gap-3">
            <Checkbox checked={r.isPresent} label={`${r.name || 'सदस्य'} हजर`} onChange={(x) => canEdit && set(i, { isPresent: x })} />
            <div className="min-w-0 flex-1 sm:max-w-72"><Input aria-label="नाव" maxLength={150} disabled={!canEdit} value={r.name} onChange={(e) => set(i, { name: e.target.value })} /></div>
            <div className="w-32 sm:w-44"><Input aria-label="हुद्दा" maxLength={80} disabled={!canEdit} value={r.designation} onChange={(e) => set(i, { designation: e.target.value })} /></div>
            {canEdit && <IconButton icon={Trash2} label="काढा" tone="danger" onClick={() => setRows((l) => l.filter((_, j) => j !== i))} />}
          </li>
        ))}
      </ul>
      {canEdit && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button variant="secondary" icon={UserPlus} onClick={() => setRows((l) => [...l, { name: '', designation: '', isPresent: true }])}>नाव जोडा</Button>
          <Button loading={busy} disabled={!rows.length} onClick={save}>उपस्थिती साठवा</Button>
          <span className="text-sm text-slate-500">हजर: {rows.filter((r) => r.isPresent).length} / {rows.length}</span>
        </div>
      )}
    </Card>
  );
}

const NEW = { tharavNo: '', subject: '', description: '', proposer: '', seconder: '' };
function Resolutions({ s, api, canAdd, canDecide, onChange }) {
  const form = useForm(NEW, { subject: { required: true } });
  const v = form.values;
  const [votes, setVotes] = useState({});
  const [busy, setBusy] = useState(0);
  const add = async () => {
    if (!form.validate()) return;
    let out;
    if (await form.submit(async () => { out = await api.addResolution(s.id, v); })) {
      notifySuccess('ठराव नोंदवला');
      form.reset(NEW);
      onChange(out);
    }
  };
  const decide = async (r, ok) => {
    setBusy(r.id);
    try {
      onChange(await api.decideResolution(r.id, ok, { votesFor: votes[r.id]?.f || null, votesAgainst: votes[r.id]?.a || null }));
    } catch (e) {
      showApiError(e);
    } finally {
      setBusy(0);
    }
  };
  const vote = (id, k) => (e) => setVotes((x) => ({ ...x, [id]: { ...x[id], [k]: e.target.value.replace(/\D/g, '') } }));
  const input = (name, label, max, wide) => <FormField id={`rs-${name}`} label={label} required={name === 'subject'} error={form.errors[name]} className={wide}><Input id={`rs-${name}`} maxLength={max} value={v[name]} error={form.errors[name]} onChange={(e) => form.setField(name, e.target.value)} /></FormField>;
  return (
    <div className="space-y-4">
      {s.resolutions.length === 0 && !canAdd && <EmptyState title="ठराव नाहीत" />}
      {s.resolutions.map((r) => (
        <Card key={r.id} className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h3 className="font-semibold text-slate-900">ठराव क्र. {r.tharavNo}: {r.subject}</h3>
            <Badge dot tone={{ approved: 'success', rejected: 'danger' }[r.status] || 'warning'}>{r.statusLabel}</Badge>
          </div>
          {r.description && <p className="mt-2 text-sm whitespace-pre-line text-slate-700">{r.description}</p>}
          <p className="mt-2 text-sm text-slate-500">सूचक: {r.proposer || '—'} · अनुमोदक: {r.seconder || '—'}{r.votesFor !== null && ` · बाजूने ${r.votesFor}, विरुद्ध ${r.votesAgainst ?? 0}`}</p>
          {r.status === 'proposed' && canDecide && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <div className="w-24"><Input aria-label="बाजूने मते" placeholder="बाजूने" inputMode="numeric" value={votes[r.id]?.f || ''} onChange={vote(r.id, 'f')} /></div>
              <div className="w-24"><Input aria-label="विरुद्ध मते" placeholder="विरुद्ध" inputMode="numeric" value={votes[r.id]?.a || ''} onChange={vote(r.id, 'a')} /></div>
              <Button size="sm" variant="success" icon={CheckCircle2} disabled={busy === r.id} onClick={() => decide(r, true)}>मंजूर</Button>
              <Button size="sm" variant="danger" icon={XCircle} disabled={busy === r.id} onClick={() => decide(r, false)}>नामंजूर</Button>
            </div>
          )}
        </Card>
      ))}
      {canAdd && (
        <Card className="p-5">
          <h3 className="mb-4 text-sm font-semibold text-slate-900">नवीन ठराव</h3>
          <form noValidate className="grid gap-4 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); add(); }}>
            {input('tharavNo', 'ठराव क्र.', 20)}
            {input('subject', 'विषय', 300, 'sm:col-span-3')}
            <FormField id="rs-desc" label="ठरावाचा मजकूर" className="sm:col-span-4" error={form.errors.description}><Textarea id="rs-desc" rows={4} maxLength={5000} value={v.description} onChange={(e) => form.setField('description', e.target.value)} /></FormField>
            {input('proposer', 'सूचक', 150, 'sm:col-span-2')}
            {input('seconder', 'अनुमोदक', 150, 'sm:col-span-2')}
            <Button type="submit" icon={Plus} loading={form.saving}>ठराव जोडा</Button>
          </form>
        </Card>
      )}
    </div>
  );
}

function Minutes({ s, api, canEdit, onChange }) {
  const [text, setText] = useState(s.minutes || '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      onChange(await api.complete(s.id, text));
      notifySuccess('कार्यवृत्त साठवले; सभा पूर्ण झाली');
    } catch (e) {
      showApiError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="p-5">
      <FormField id="mn-text" label="कार्यवृत्त"><Textarea id="mn-text" rows={12} maxLength={10000} disabled={!canEdit} value={text} onChange={(e) => setText(e.target.value)} /></FormField>
      {canEdit && <Button className="mt-4" loading={busy} onClick={save}>{s.status === 'completed' ? 'कार्यवृत्त साठवा' : 'साठवा व सभा पूर्ण करा'}</Button>}
    </Card>
  );
}

function Screen() {
  const { id } = useParams();
  const { gp } = useGp();
  const { can } = useAuth();
  const api = useMemo(() => egramApi.sabhas(gp.id), [gp.id]);
  const [s, setS] = useState(null);
  const [types, setTypes] = useState([]);
  const [tab, setTab] = useState('info');
  const [editing, setEditing] = useState(false);
  const [missing, setMissing] = useState(false);
  const load = useCallback(() => api.get(id).then(setS).catch((e) => { showApiError(e); setMissing(true); }), [api, id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { api.types().then(setTypes).catch(() => {}); }, [api]);
  if (missing) return <EmptyState title="सभा सापडली नाही" action={<Link className="text-brand-700 hover:underline" to="/gp/sabha/meetings">सभांची यादी</Link>} />;
  if (!s) return <Skeleton className="h-64 w-full" />;
  const canEdit = can('mobile-sabha', 'edit');
  return (
    <>
      <Link to="/gp/sabha/meetings" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-600 hover:text-brand-700"><ArrowLeft className="size-4" aria-hidden="true" /> सभांची यादी</Link>
      <PageHeader
        title={s.title}
        subtitle={s.typeLabel}
        description={`${dmy(s.date)}${s.time ? ` · ${s.time}` : ''}${s.venue ? ` · ${s.venue}` : ''}`}
        actions={
          <>
            <Badge tone={SABHA_STATUS[s.status]?.[1]} dot>{SABHA_STATUS[s.status]?.[0]}</Badge>
            <Button variant="secondary" icon={Printer} onClick={() => print('सभेची नोटीस', noticeHtml(gp, s))}>नोटीस</Button>
            <Button variant="secondary" icon={FileText} onClick={() => print('कार्यवृत्त', minutesHtml(gp, s))}>कार्यवृत्त छापा</Button>
            {canEdit && <Button icon={Pencil} onClick={() => setEditing(true)}>बदल</Button>}
          </>
        }
      />
      <Tabs className="mb-4 flex-wrap" value={tab} onChange={setTab} tabs={[{ key: 'info', label: 'विषय' }, { key: 'attendance', label: 'उपस्थिती', count: s.attendanceSummary.present }, { key: 'resolutions', label: 'ठराव', count: s.resolutions.length }, { key: 'minutes', label: 'कार्यवृत्त' }]} />
      {tab === 'info' && <Card className="p-5">{lines(s.agenda).length ? <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-800">{lines(s.agenda).map((x, i) => <li key={i}>{x.replace(/^[\d०-९]+[.)]\s*/, '')}</li>)}</ol> : <p className="text-sm text-slate-500">सभेपुढील विषय लिहिलेले नाहीत.</p>}</Card>}
      {tab === 'attendance' && <Attendance s={s} api={api} canEdit={canEdit} onChange={setS} />}
      {tab === 'resolutions' && <Resolutions s={s} api={api} canAdd={can('mobile-sabha', 'create')} canDecide={canEdit} onChange={setS} />}
      {tab === 'minutes' && <Minutes key={s.id} s={s} api={api} canEdit={canEdit} onChange={setS} />}
      {editing && <SabhaForm api={api} sabha={s} types={types} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); load(); }} />}
    </>
  );
}

export default function SabhaDetailPage() {
  return <RequireGp><Screen /></RequireGp>;
}
