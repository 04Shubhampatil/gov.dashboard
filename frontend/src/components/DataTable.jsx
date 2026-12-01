import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, ChevronsUpDown, Columns3, FileDown, FileSpreadsheet, FileText, RefreshCw, Search, SearchX } from 'lucide-react';
import { toMarathiDigits } from '../utils/marathi';
import { exportCsv, exportExcel, printTable } from '../utils/excel';
import { showApiError, notifySuccess } from '../utils/notify';
import { cleanParams } from '../api/resources';
import { Button, Card, Checkbox, EmptyState, Input, Pagination, Skeleton, cn } from './ui';

const PAGE_SIZES = [10, 25, 50, 100, 200, 500, 600, 750];
const EXPORT_LIMIT = 1000; // server maximum per request; exports page through everything

function cellText(col, row, idx) {
  if (col.excel) return col.excel(row, idx);
  if (col.serial) return idx + 1;
  const v = col.key ? row[col.key] : '';
  return v === null || v === undefined ? '' : v;
}

/**
 * Server-side data table (docs/API.md list contract).
 *
 * columns: [{ key, header, sortKey?, serial?, render?(row, idx), excel?(row, idx), export?: false, className?, align?: 'right'|'center' }]
 * fetcher(params) → Promise<{ data, meta }>; `params` = extra filters merged into every request.
 * `filters` = extra toolbar nodes; `emptyAction` = node rendered in the empty state.
 */
export default function DataTable({
  columns,
  fetcher,
  params = {},
  reloadKey = 0,
  excelName = 'export',
  filters,
  // No sort by default: rows come back in the order they were entered. Sorting is the user's choice.
  defaultSort = null,
  defaultOrder = null,
  defaultLimit = 10,
  onMeta,
  searchPlaceholder = 'शोधा… (Search)',
  emptyTitle = 'माहिती उपलब्ध नाही',
  emptyDescription = 'अजून कोणतीही नोंद नाही.',
  emptyAction,
  caption,
  exports = ['excel'],
}) {
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState({});
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(defaultLimit);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState(defaultSort);
  const [order, setOrder] = useState(defaultOrder);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [hidden, setHidden] = useState({});
  const [colsOpen, setColsOpen] = useState(false);
  const [tick, setTick] = useState(0);
  const reqId = useRef(0);
  const colsRef = useRef(null);
  const paramsKey = JSON.stringify(params);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => setPage(1), [paramsKey]);

  useEffect(() => {
    const onDoc = (e) => colsRef.current && !colsRef.current.contains(e.target) && setColsOpen(false);
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const query = useCallback(
    (overrides = {}) => cleanParams({ page, limit, search, ...(sort ? { sort, order: order || 'asc' } : {}), ...params, ...overrides }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [page, limit, search, sort, order, paramsKey]
  );

  useEffect(() => {
    const my = ++reqId.current;
    setLoading(true);
    fetcher(query())
      .then(({ data, meta: m }) => {
        if (my !== reqId.current) return;
        setRows(data || []);
        setMeta(m || {});
        onMeta?.(m || {});
      })
      .catch((err) => {
        if (my !== reqId.current) return;
        setRows([]);
        showApiError(err, 'माहिती मिळवता आली नाही');
      })
      .finally(() => my === reqId.current && setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, reloadKey, tick]);

  const visible = columns.filter((c) => !hidden[c.header]);
  const filtered = meta.filtered ?? meta.total ?? 0;
  const total = meta.total ?? filtered;
  const pages = Math.max(1, Math.ceil(filtered / limit));
  const from = filtered === 0 ? 0 : (page - 1) * limit + 1;
  const to = Math.min(page * limit, filtered);
  const firstLoad = loading && rows.length === 0;

  // after a delete or a narrower filter the current page can fall past the end — step back to the last page
  useEffect(() => {
    if (!loading && page > pages) setPage(pages);
  }, [loading, page, pages]);

  const onSort = (col) => {
    if (!col.sortKey) return;
    // asc → desc → back to entry order
    if (sort === col.sortKey) {
      if (order === 'desc') {
        setSort(null);
        setOrder(null);
      } else setOrder('desc');
    } else {
      setSort(col.sortKey);
      setOrder('asc');
    }
    setPage(1);
  };

  const doExport = async (kind = 'excel') => {
    setExporting(true);
    try {
      // fetch every matching row, EXPORT_LIMIT at a time
      const data = [];
      for (let p = 1; ; p += 1) {
        const res = await fetcher(query({ page: p, limit: EXPORT_LIMIT }));
        data.push(...(res.data || []));
        const n = res.meta?.filtered ?? res.meta?.total ?? 0;
        if (!res.data?.length || data.length >= n) break;
      }
      const cols = visible.filter((c) => c.export !== false);
      const headers = cols.map((c) => c.header);
      const body = (data || []).map((r, i) => cols.map((c) => cellText(c, r, i)));
      if (kind === 'csv') await exportCsv(excelName, headers, body);
      else if (kind === 'pdf') printTable(caption || excelName, headers, body);
      else await exportExcel(excelName, headers, body);
      if (kind !== 'pdf') notifySuccess(`${kind.toUpperCase()} तयार (${(data || []).length} नोंदी)`);
    } catch (err) {
      showApiError(err, 'Export अयशस्वी');
    } finally {
      setExporting(false);
    }
  };

  const skeletonRows = useMemo(() => Array.from({ length: Math.min(limit, 6) }), [limit]);
  const alignCls = (c) => (c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left');

  return (
    <Card className="overflow-hidden">
      {/* toolbar */}
      <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between dark:border-slate-800">
        <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="w-full sm:w-72">
            <Input icon={Search} type="search" placeholder={searchPlaceholder} aria-label="Search table" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
          </div>
          {filters}
        </div>
        <div className="flex flex-wrap items-center gap-2" data-noprint>
          <div ref={colsRef} className="relative">
            <Button variant="secondary" size="md" icon={Columns3} onClick={() => setColsOpen((v) => !v)} aria-expanded={colsOpen} aria-haspopup="true">
              <span className="tabular-nums">{visible.length}</span>
              <span className="hidden sm:inline">columns</span>
            </Button>
            {colsOpen && (
              <div className="absolute right-0 z-30 mt-2 w-60 animate-scale-in rounded-xl border border-slate-200 bg-white p-2 shadow-pop dark:border-slate-700 dark:bg-slate-900">
                <p className="px-2 pt-1 pb-2 text-xs font-semibold tracking-wide text-slate-400 uppercase">Visible columns</p>
                {columns.map((c) => (
                  <label key={c.header} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800">
                    <Checkbox checked={!hidden[c.header]} onChange={() => setHidden((h) => ({ ...h, [c.header]: !h[c.header] }))} label={c.header} />
                    <span className="truncate">{c.header}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
          <Button variant="secondary" size="icon" onClick={() => setTick((t) => t + 1)} aria-label="Refresh" title="Refresh">
            <RefreshCw className={cn('size-4', loading && 'animate-spin')} aria-hidden="true" />
          </Button>
          {exports.includes('csv') && (
            <Button variant="secondary" icon={FileDown} disabled={exporting} onClick={() => doExport('csv')}>
              CSV
            </Button>
          )}
          {exports.includes('excel') && (
            <Button variant="secondary" icon={FileSpreadsheet} loading={exporting} onClick={() => doExport('excel')} className="text-emerald-700 dark:text-emerald-400">
              <span className="hidden sm:inline">{exports.length > 1 ? 'Excel' : 'Export Excel'}</span>
              <span className="sm:hidden">Excel</span>
            </Button>
          )}
          {exports.includes('pdf') && (
            <Button variant="secondary" icon={FileText} disabled={exporting} onClick={() => doExport('pdf')} className="text-rose-700 dark:text-rose-400">
              PDF
            </Button>
          )}
        </div>
      </div>

      {/* table */}
      <div className="scrollbar-thin max-h-[65vh] overflow-auto">
        <table className="w-full min-w-[640px] border-separate border-spacing-0 text-sm">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead className="sticky top-0 z-10">
            <tr>
              {visible.map((c) => {
                const sorted = c.sortKey && sort === c.sortKey;
                const SortIcon = sorted ? (order === 'asc' ? ChevronUp : ChevronDown) : ChevronsUpDown;
                return (
                  <th
                    key={c.header}
                    scope="col"
                    aria-sort={sorted ? (order === 'asc' ? 'ascending' : 'descending') : undefined}
                    className={cn(
                      'border-b border-slate-200 bg-slate-50/95 px-4 py-3 text-xs font-semibold tracking-wide whitespace-nowrap text-slate-500 uppercase backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 dark:text-slate-400',
                      alignCls(c),
                      c.className
                    )}
                  >
                    {c.sortKey ? (
                      <button type="button" onClick={() => onSort(c)} className={cn('group inline-flex items-center gap-1 rounded hover:text-slate-900 dark:hover:text-white', sorted && 'text-slate-900 dark:text-white')}>
                        {c.header}
                        <SortIcon className={cn('size-3.5', sorted ? 'opacity-100' : 'opacity-40 group-hover:opacity-80')} aria-hidden="true" />
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {firstLoad ? (
              skeletonRows.map((_, i) => (
                <tr key={i}>
                  {visible.map((c, j) => (
                    <td key={c.header} className="border-b border-slate-100 px-4 py-3.5 dark:border-slate-800">
                      <Skeleton className={cn('h-4', j === 0 ? 'w-8' : j % 2 ? 'w-40' : 'w-24')} />
                    </td>
                  ))}
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={visible.length}>
                  {search || Object.values(cleanParams(params)).length ? (
                    <EmptyState icon={SearchX} title="जुळणारी नोंद सापडली नाही" description="शोध किंवा फिल्टर बदलून पहा." />
                  ) : (
                    <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />
                  )}
                </td>
              </tr>
            ) : (
              rows.map((r, i) => {
                const idx = (page - 1) * limit + i;
                return (
                  <tr key={r.id ?? i} className={cn('transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40', loading && 'opacity-60')}>
                    {visible.map((c) => (
                      <td key={c.header} className={cn('border-b border-slate-100 px-4 py-3 align-middle text-slate-700 dark:border-slate-800 dark:text-slate-300', alignCls(c), c.className)}>
                        {c.serial ? <span className="text-slate-500 tabular-nums dark:text-slate-400">{toMarathiDigits(idx + 1)}</span> : c.render ? c.render(r, idx) : (r[c.key] ?? '')}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* footer */}
      <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between" data-noprint>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-500 dark:text-slate-400">
          <span aria-live="polite" className="tabular-nums">
            Showing <span className="font-medium text-slate-900 dark:text-white">{from}–{to}</span> of{' '}
            <span className="font-medium text-slate-900 dark:text-white">{filtered}</span>
            {filtered !== total && <> (filtered from {total})</>}
          </span>
          <label className="flex items-center gap-2">
            <span>Rows</span>
            <select
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                setPage(1);
              }}
              className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-700 focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>
        <Pagination page={page} pages={pages} onChange={(p) => setPage(Math.min(Math.max(1, p), pages))} />
      </div>
    </Card>
  );
}
