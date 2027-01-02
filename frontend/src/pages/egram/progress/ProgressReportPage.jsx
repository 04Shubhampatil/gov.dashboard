import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { FileSpreadsheet, Printer } from 'lucide-react';
import { useGp, gpPath } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import { PROGRESS_REPORTS } from '../../../config/progressReports';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import ReportTable, { Figures } from '../../../components/egram/ReportTable';
import { Button, Card, EmptyState, FormField, Select, Skeleton } from '../../../components/ui';
import { exportCells } from '../../../utils/excel';
import { showApiError } from '../../../utils/notify';
import { dmy, esc, gpHead, printDocument, rs, useFinancialYears } from '../../../utils/egramPrint';
import { thisMonth } from '../n5/shared';
import { monthsOfYear } from '../n6/N6ClassificationPage';

const RIGHT = ['rs', 'n', 'qty', 'pct'];
/** A cell as shown on screen and in print; `unit` comes with its column. */
function show(v, unit) {
  if (v === null || v === undefined) return '—';
  if (unit === 'rs') return rs(v);
  if (unit === 'pct') return `${Number(v).toFixed(2)}%`;
  if (unit === 'qty') return Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  if (unit === 'date') return dmy(v);
  return v === '' ? '' : String(v);
}
const line = (t, cells) => cells.map((c, i) => show(c, t.heads[i][1]));
const sub = (d) => `आर्थिक वर्ष ${d.financialYear} · महिना ${d.monthLabel}`;

function printHtml(gp, report, d) {
  const cells = (t, r) => line(t, r).map((c, i) => `<td${RIGHT.includes(t.heads[i][1]) ? ' class="n"' : ''}>${esc(c)}</td>`).join('');
  const tables = d.tables.map((t) => `<h2 style="text-align:left;margin-top:14px">${esc(t.title)}</h2>${
    t.rows.length
      ? `<table><thead><tr>${t.heads.map(([h, u]) => `<th${RIGHT.includes(u) ? ' class="n"' : ''}>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>${t.rows.map((r) => `<tr>${cells(t, r)}</tr>`).join('')}${t.total ? `<tr class="tot">${cells(t, t.total)}</tr>` : ''}</tbody></table>`
      : '<p class="note">नोंद नाही</p>'
  }`);
  return `<div class="doc">${gpHead(gp, `${report.no} — ${report.title}`, sub(d))}
    <div class="meta">${d.figures.map(([l, v, u]) => `<span>${esc(l)}: <b>${esc(show(v, u))}</b></span>`).join('')}</div>
    ${tables.join('')}
    <div class="sign"><span class="stamp">ग्रामपंचायत शिक्का</span><span>सरपंच</span><span>ग्रामसेवक / सचिव</span></div></div>`;
}

/** One sheet: the headings, then every table of the report with its amounts as numbers. */
function toExcel(gp, report, d) {
  const width = Math.max(...d.tables.map((t) => t.heads.length));
  const raw = (t, r) => r.map((c, i) => (t.heads[i][1] === 'date' ? (c ? dmy(c) : '') : c ?? ''));
  const cells = [[`${report.no} — ${report.title}`], [gpPath(gp)], [sub(d)]];
  for (const t of d.tables) {
    cells.push([], [t.title], t.heads.map(([h, u]) => (u === 'rs' ? `${h} (₹)` : h)), ...t.rows.map((r) => raw(t, r)));
    if (t.rows.length && t.total) cells.push(raw(t, t.total));
  }
  return exportCells(`${report.no} ${d.monthLabel}`, cells, { titleRows: 3, widths: Array.from({ length: width }, (_, i) => (i === 0 ? 34 : 20)) });
}

/** A monthly progress report: figures up to last month and in the chosen month, all worked out by the server. */
function Screen({ slug }) {
  const { gp } = useGp();
  const report = PROGRESS_REPORTS[slug];
  const api = useMemo(() => egramApi.progress(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [f, setF] = useState({ financialYearId: '', month: '' });
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);

  const fyLabel = years.find((y) => String(y.value) === f.financialYearId)?.label;
  const months = useMemo(() => monthsOfYear(fyLabel), [fyLabel]);
  useEffect(() => {
    const cur = years.find((y) => y.isCurrent) || years[0];
    if (cur && !f.financialYearId) setF((x) => ({ ...x, financialYearId: String(cur.value) }));
  }, [years, f.financialYearId]);
  useEffect(() => {
    if (!months.length || months.some((m) => m.value === f.month)) return;
    // the running month, or the whole of a past year
    setF((x) => ({ ...x, month: (months.find((m) => m.value === thisMonth()) || months.at(-1)).value }));
  }, [months, f.month]);
  useEffect(() => {
    setData(null);
    setFailed(false);
    if (!months.some((m) => m.value === f.month)) return undefined;
    let stale = false;
    api.report(slug, f).then((d) => { if (!stale) setData(d); }).catch((e) => { if (!stale) { setFailed(true); showApiError(e); } });
    return () => { stale = true; };
  }, [api, slug, f, months]);

  const attempt = (fn) => async () => { try { await fn(); } catch (e) { showApiError(e); } };
  const wide = data?.tables.some((t) => t.heads.length > 7);
  return (
    <>
      <PageHeader
        title={report.title}
        subtitle={`मासिक प्रगती अहवाल · ${report.no}`}
        description={report.about}
        actions={data && (
          <>
            <Button variant="secondary" icon={FileSpreadsheet} onClick={attempt(() => toExcel(gp, report, data))}>Excel</Button>
            <Button variant="secondary" icon={Printer} onClick={attempt(() => printDocument(`${report.no} ${data.monthLabel}`, printHtml(gp, report, data), { landscape: wide }))}>प्रिंट</Button>
          </>
        )}
      />
      <Card className="mb-5 flex flex-wrap items-end gap-4 p-5">
        <FormField id="pr-fy" label="आर्थिक वर्ष" required className="w-full sm:w-52"><Select id="pr-fy" options={years} value={f.financialYearId} isClearable={false} onChange={(v) => setF((x) => ({ ...x, financialYearId: v ? String(v) : '' }))} /></FormField>
        <FormField id="pr-month" label="महिना" required className="w-full sm:w-52"><Select id="pr-month" options={months} value={f.month} isClearable={false} onChange={(v) => setF((x) => ({ ...x, month: v ? String(v) : '' }))} /></FormField>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          {report.links.map(([label, to]) => (
            <Link key={to} to={to} className="inline-flex h-10 items-center rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-700 hover:bg-slate-50">{label}</Link>
          ))}
        </div>
      </Card>
      {failed && <EmptyState title="अहवाल तयार करता आला नाही" description="थोड्या वेळाने पुन्हा प्रयत्न करा." />}
      {!data && !failed && <Skeleton className="h-64 w-full" />}
      {data && (
        <>
          <Figures items={data.figures.map(([label, v, u]) => [label, show(v, u)])} />
          {data.notes.map((n) => <p key={n} className="mb-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-600">{n}</p>)}
          {data.tables.map((t) => (
            <section key={t.title} className="mb-6">
              <h2 className="mb-3 text-base font-semibold text-slate-900">{t.title}</h2>
              {t.rows.length ? (
                <ReportTable caption={t.title} heads={t.heads.map(([label, u]) => ({ label, n: RIGHT.includes(u) }))} rows={t.rows.map((r) => line(t, r))} total={t.total && line(t, t.total)} minWidth={t.heads.length * 115} />
              ) : (
                <EmptyState title={t.empty || 'नोंद नाही'} />
              )}
            </section>
          ))}
        </>
      )}
    </>
  );
}

export default function ProgressReportPage() {
  const { slug } = useParams();
  if (!PROGRESS_REPORTS[slug]) return <Navigate to="/gp/dashboard" replace />;
  return (
    <RequireGp>
      <Screen key={slug} slug={slug} />
    </RequireGp>
  );
}
