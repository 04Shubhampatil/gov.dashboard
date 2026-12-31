import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Pencil } from 'lucide-react';
import { useAuth } from '../../../context/AuthContext';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import { apiError } from '../../../api/client';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Button, Card, EmptyState, Input, Pagination, Skeleton, useConfirm } from '../../../components/ui';
import { notifySuccess, showApiError } from '../../../utils/notify';
import { rs, useFinancialYears } from '../../../utils/egramPrint';
import { toMarathiDigits } from '../../../utils/marathi';
import FilterCard, { NO_FILTER, inKind, matching } from './FilterCard';

const PER_PAGE = 50;
const cell = 'border border-slate-200 px-4 py-2';
const num = `${cell} text-right tabular-nums`;
const head = 'border border-slate-300 px-4 py-2.5 font-semibold';

const paise = (v) => Math.round((Number(v) || 0) * 100);
const decimals = (v) => v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');

/** All demand rows of a year (the list API gives at most 1000 at a time). */
async function loadYear(api, financialYearId) {
  const rows = [];
  for (let page = 1; ; page += 1) {
    const { data, meta } = await api.list({ financialYearId, page, limit: 1000, sort: 'propertyNo', order: 'asc' });
    rows.push(...data);
    if (!data.length || rows.length >= meta.filtered) return rows;
  }
}

/** The lines of the bill that can be filled: मागील बाकी of each tax of the chosen kind, and last year's दंड. */
const linesOf = (d, kind) => [
  ...d.heads.filter((h) => inKind(kind, h.key)).map((h) => ({ key: h.key, field: `heads.${h.key}.old`, label: h.label, old: h.old, paid: h.collectedOld, current: h.pendingCurrent })),
  ...(kind === 'water' ? [] : [{ key: 'penalty', field: 'penaltyOld', label: 'दंड', old: d.penaltyOld.amount, paid: d.penaltyOld.collected, current: d.penaltyCurrent.pending }]),
];

/** The कर मागणी बिल of one property with मागील बाकी as input boxes. Current tax, नोटीस फी and सूट are shown only. */
function Editor({ api, demand: d, kind, canEdit, hasNext, onDirty, onBack, onSaved }) {
  const lines = linesOf(d, kind);
  const [v, setV] = useState(() => Object.fromEntries(linesOf(d, 'all').map((l) => [l.key, l.old ? String(l.old) : ''])));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState('');
  const paidAny = lines.some((l) => l.paid > 0);

  const left = (l) => paise(v[l.key]) - paise(l.paid);
  const extra = kind === 'water' ? [] : [['नोटीस फी', paise(d.noticeFee.pending)], ['सूट (−)', -paise(d.discount.pending)]].filter(([, p]) => p);
  const totalOld = lines.reduce((s, l) => s + left(l), 0);
  const totalCurrent = lines.reduce((s, l) => s + paise(l.current), 0) + extra.reduce((s, [, p]) => s + p, 0);

  const change = (l) => (e) => {
    setV((x) => ({ ...x, [l.key]: decimals(e.target.value) }));
    setErrors((x) => ({ ...x, [l.field]: undefined }));
    onDirty(true);
  };
  const save = async (next) => {
    setSaving(next ? 'next' : 'save');
    setErrors({});
    try {
      const saved = await api.update(d.id, {
        heads: Object.fromEntries(d.heads.map((h) => [h.key, { old: Number(v[h.key]) || 0, current: h.current }])),
        penaltyOld: Number(v.penalty) || 0,
        penaltyCurrent: d.penaltyCurrent.amount,
        noticeFee: d.noticeFee.amount,
        discount: d.discount.amount,
        remarks: d.remarks || '',
      });
      notifySuccess(`मिळकत क्र. ${d.propertyNo} ची मागील थकबाकी साठवली`);
      onSaved(saved, next);
    } catch (err) {
      const e = apiError(err);
      if (e.details?.length) setErrors(Object.fromEntries(e.details.map((x) => [x.field, x.message])));
      else showApiError(err);
    } finally {
      setSaving('');
    }
  };
  const hidden = Object.entries(errors).filter(([field, message]) => message && !lines.some((l) => l.field === field));

  return (
    <Card className="p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">मागील थकबाकी — मालमत्ता क्र. {d.propertyNo}</h2>
          <p className="text-sm text-slate-500">आर्थिक वर्ष {d.financialYear}</p>
        </div>
        <Button variant="secondary" icon={ArrowLeft} onClick={onBack}>यादीकडे परत</Button>
      </div>
      <dl className="mb-4 flex flex-wrap gap-x-8 gap-y-1 text-sm">
        {[['वॉर्ड', d.ward], ['रस्ता', d.road], ['कर देणाऱ्याचे नाव', d.owner], ['भोगवटादार', d.occupant]].map(([k, x]) => (
          <div key={k} className="flex gap-1.5"><dt className="text-slate-600">{k}:</dt><dd className="font-semibold text-slate-900">{x || '—'}</dd></div>
        ))}
      </dl>
      <form onSubmit={(e) => { e.preventDefault(); save(false); }}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-sm">
            <caption className="sr-only">मालमत्ता क्र. {d.propertyNo} ची मागील थकबाकी</caption>
            <thead className="bg-slate-100 text-slate-900">
              <tr>
                <th className={`${head} text-left`}>कराचे नाव</th>
                <th className={`${head} w-52 text-right`}>मागील बाकी (₹)</th>
                {paidAny && <th className={`${head} text-right`}>मागील वसूल</th>}
                <th className={`${head} text-right`}>चालू कर</th>
                <th className={`${head} text-right`}>एकूण देय</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.key}>
                  <td className={`${cell} text-slate-900`}>{l.label}</td>
                  <td className={cell}>
                    <Input aria-label={`${l.label} मागील बाकी`} inputMode="decimal" className="h-9 text-right" placeholder="0" value={v[l.key]} disabled={!canEdit} error={errors[l.field]} onChange={change(l)} />
                    {errors[l.field] && <p className="mt-1 text-xs text-rose-600">{errors[l.field]}</p>}
                  </td>
                  {paidAny && <td className={`${num} text-emerald-700`}>{rs(l.paid)}</td>}
                  <td className={num}>{rs(l.current)}</td>
                  <td className={num}>{rs((left(l) + paise(l.current)) / 100)}</td>
                </tr>
              ))}
              {extra.map(([label, p]) => (
                <tr key={label}>
                  <td className={`${cell} text-slate-900`}>{label}</td>
                  <td className={cell} />
                  {paidAny && <td className={cell} />}
                  <td className={num}>{rs(p / 100)}</td>
                  <td className={num}>{rs(p / 100)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-50 font-semibold text-slate-900">
              <tr>
                <td className={cell}>एकूण देय रक्कम</td>
                <td className={num} colSpan={paidAny ? 2 : 1}>{rs(totalOld / 100)}</td>
                <td className={num}>{rs(totalCurrent / 100)}</td>
                <td className={num}>{rs((totalOld + totalCurrent) / 100)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        {hidden.map(([field, message]) => <p key={field} className="mt-3 text-sm text-rose-600">{message}</p>)}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">जुन्या नोंदवहीतील न भरलेली रक्कम मागील बाकीत भरा. चालू कर नमुना ८ मधून येतो.</p>
          {canEdit && (
            <div className="flex flex-wrap gap-2">
              {hasNext && <Button variant="secondary" loading={saving === 'next'} disabled={!!saving} onClick={() => save(true)}>साठवा व पुढील मिळकत</Button>}
              <Button type="submit" loading={saving === 'save'} disabled={!!saving}>साठवा</Button>
            </div>
          )}
        </div>
      </form>
    </Card>
  );
}

/** नमुना ९ — मागील थकबाकी लावणे: choose a property, then fill last year's dues on its bill. */
function Screen() {
  const { can } = useAuth();
  const { gp } = useGp();
  const confirm = useConfirm();
  const api = useMemo(() => egramApi.n9(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [yearId, setYearId] = useState('');
  const [kind, setKind] = useState('all');
  const [filter, setFilter] = useState(NO_FILTER);
  const [rows, setRows] = useState(null);
  const [page, setPage] = useState(1);
  const [demand, setDemand] = useState(null);
  const dirty = useRef(false);
  const onDirty = useCallback((x) => { dirty.current = x; }, []);
  const canEdit = can('legacy-65', 'edit');

  useEffect(() => {
    const cur = years.find((y) => y.isCurrent) || years[0];
    if (cur) setYearId((x) => x || String(cur.value));
  }, [years]);
  useEffect(() => {
    if (!yearId) return undefined;
    let live = true;
    setRows(null);
    setDemand(null);
    setFilter(NO_FILTER);
    setPage(1);
    loadYear(api, yearId)
      .then((list) => live && setRows(list))
      .catch((err) => {
        if (!live) return;
        setRows([]);
        showApiError(err);
      });
    return () => { live = false; };
  }, [api, yearId]);

  /** Runs `fn` unless there are unsaved figures the user wants to keep. */
  const leave = async (fn) => {
    if (dirty.current && !(await confirm({ title: 'न साठवता पुढे जायचे?', description: 'भरलेली मागील बाकी अजून साठवलेली नाही.', confirmLabel: 'न साठवता पुढे' }))) return;
    dirty.current = false;
    fn();
  };
  const open = async (row) => {
    try {
      setDemand(await api.get(row.id)); // the latest figures, not those of the list
      window.scrollTo({ top: 0 });
    } catch (err) {
      showApiError(err);
    }
  };

  const all = rows || [];
  const list = matching(all, filter);
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const nextOf = (id) => {
    const area = matching(all, { ...filter, propertyId: '' });
    return area[area.findIndex((r) => r.id === id) + 1];
  };

  const onFilter = (f) =>
    leave(() => {
      setFilter(f);
      setPage(1);
      setDemand(null);
      if (f.propertyId) open(all.find((r) => String(r.propertyId) === f.propertyId));
    });
  const onSaved = (saved, next) => {
    dirty.current = false;
    setRows((x) => x.map((r) => (r.id === saved.id ? saved : r)));
    const to = next && nextOf(saved.id);
    if (!to) {
      setDemand(null);
      setFilter((f) => ({ ...f, propertyId: '' }));
      return;
    }
    setFilter((f) => (f.propertyId ? { ...f, propertyId: String(to.propertyId) } : f));
    open(to);
  };

  const old = (r) => (linesOf(r, kind).reduce((s, l) => s + paise(l.old) - paise(l.paid), 0)) / 100;
  const current = (r) => {
    const extra = kind === 'water' ? 0 : paise(r.noticeFee.pending) - paise(r.discount.pending);
    return (linesOf(r, kind).reduce((s, l) => s + paise(l.current), 0) + extra) / 100;
  };

  return (
    <>
      <PageHeader title="मागील थकबाकी लावणे" subtitle="नमुना क्रमांक ९ — वार्षिक कामकाज" description="मिळकत निवडा व तिच्या बिलात मागील वर्षाची बाकी भरा" />
      <FilterCard rows={all} kind={kind} onKind={setKind} years={years} yearId={yearId} onYear={(y) => leave(() => setYearId(y))} filter={filter} onFilter={onFilter} />

      {demand ? (
        <Editor
          key={`${demand.id}-${demand.updatedAt}`}
          api={api}
          demand={demand}
          kind={kind}
          canEdit={canEdit}
          hasNext={!!nextOf(demand.id)}
          onDirty={onDirty}
          onBack={() => leave(() => { setDemand(null); setFilter((f) => ({ ...f, propertyId: '' })); })}
          onSaved={onSaved}
        />
      ) : !rows ? (
        <Skeleton className="h-64 w-full" />
      ) : !all.length ? (
        <EmptyState
          title="या वर्षासाठी कर मागणी तयार नाही"
          description="मागील थकबाकी कर मागणीत लावली जाते, म्हणून आधी मागणी तयार करा."
          action={<Link to="/gp/n9/demands" className="font-medium text-brand-700 underline">वार्षिक कर मागणी</Link>}
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto p-5">
            <table className="w-full min-w-[820px] border-collapse text-sm">
              <caption className="sr-only">मिळकती व त्यांची मागील बाकी</caption>
              <thead className="bg-slate-100 text-slate-900">
                <tr>
                  {['अ. क्र.', 'मिळकत क्र.', 'कर दात्याचे नाव', 'वॉर्ड', 'रस्ता'].map((x) => <th key={x} className={`${head} text-left`}>{x}</th>)}
                  {['मागील बाकी', 'चालू बाकी', 'एकूण बाकी'].map((x) => <th key={x} className={`${head} text-right`}>{x}</th>)}
                  <th className={head}>कृती</th>
                </tr>
              </thead>
              <tbody>
                {list.slice((page - 1) * PER_PAGE, page * PER_PAGE).map((r, i) => (
                  <tr key={r.id}>
                    <td className={cell}>{toMarathiDigits((page - 1) * PER_PAGE + i + 1)}</td>
                    <td className={`${cell} font-semibold text-slate-900`}>{r.propertyNo}</td>
                    <td className={cell}>{r.owner}</td>
                    <td className={cell}>{r.ward}</td>
                    <td className={cell}>{r.road}</td>
                    <td className={`${num} font-semibold ${old(r) ? 'text-amber-700' : ''}`}>{rs(old(r))}</td>
                    <td className={num}>{rs(current(r))}</td>
                    <td className={num}>{rs((paise(old(r)) + paise(current(r))) / 100)}</td>
                    <td className={`${cell} text-center`}><Button size="sm" variant="secondary" icon={Pencil} onClick={() => open(r)}>{canEdit ? 'थकबाकी लावा' : 'पहा'}</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pages > 1 && <div className="flex justify-end px-5 pb-4"><Pagination page={page} pages={pages} onChange={setPage} /></div>}
        </Card>
      )}
    </>
  );
}

export default function ArrearsEntryPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
