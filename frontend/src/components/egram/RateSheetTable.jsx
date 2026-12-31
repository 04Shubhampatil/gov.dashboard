import { useEffect, useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import RowActions from '../RowActions';
import { Button, Card, EmptyState, Select, Skeleton, StatusBadge } from '../ui';
import { cleanParams } from '../../api/resources';
import { exportCells } from '../../utils/excel';
import { toMarathiDigits } from '../../utils/marathi';
import { sheetTitle, two, whole } from '../../utils/rateSheet';
import { showApiError } from '../../utils/notify';

const cell = 'border border-slate-700 px-3 py-2.5';

/**
 * Saved rates as the village's printed table: one table per कालावधी / आर्थिक वर्ष, rows in the order they were entered.
 * `sheet` = one of RATE_SHEETS with `table`: group, label and title of a table, name and the four figures of a row.
 */
export default function RateSheetTable({ gp, sheet, module, api, params, reloadKey, filterLabel, choices, filter, onFilter, emptyAction, onView, onEdit, onToggle, onDelete }) {
  const [rows, setRows] = useState(null);
  const key = JSON.stringify(params);
  useEffect(() => {
    let live = true;
    api
      .list(cleanParams({ ...JSON.parse(key), sort: 'id', order: 'asc', limit: 1000 }))
      .then((r) => live && setRows(r.data))
      .catch((err) => {
        if (live) setRows([]);
        showApiError(err);
      });
    return () => {
      live = false;
    };
  }, [api, key, reloadKey]);

  const tables = [...Map.groupBy(rows || [], sheet.table.group)].map(([id, list]) => ({
    id,
    list,
    head: sheetTitle(gp, sheet.table.title(list[0]), sheet.caption).flat(),
  }));
  const save = (t) =>
    exportCells(`${sheet.name} ${sheet.table.label(t.list[0])} — ${gp.nameMr || gp.nameEn}`, [...t.head.map((h) => [h]), sheet.heads, ...t.list.map((r, i) => [i + 1, sheet.table.name(r), ...sheet.table.figures(r).map((v) => v ?? '')])], { titleRows: 3, widths: sheet.widths }).catch(showApiError);

  return (
    <Card className="p-5">
      <Select className="w-full sm:w-64" aria-label={filterLabel} placeholder={`सर्व ${filterLabel}`} options={choices} value={filter} onChange={(x) => onFilter(x ? String(x) : '')} />
      {!rows && <Skeleton className="mt-5 h-48 w-full" />}
      {rows?.length === 0 && <EmptyState title="माहिती उपलब्ध नाही" description="अजून कोणतीही नोंद नाही." action={emptyAction} />}
      {tables.map((t) => (
        <section key={t.id} className="mt-6" aria-label={t.head[1]}>
          <h2 className="text-center text-lg font-bold text-slate-900">{t.head[0]}</h2>
          <p className="mt-1 text-center text-sm font-semibold text-slate-900">{toMarathiDigits(t.head[1])}</p>
          <div className="mt-3 overflow-x-auto xl:overflow-x-visible">
            <table className="w-full min-w-[820px] border-collapse text-center text-sm font-medium text-slate-900">
              <caption className="border border-b-0 border-slate-700 bg-sky-50 px-3 py-2.5 text-base font-bold">{t.head[2]}</caption>
              <thead className="bg-[#bfdfff]">
                <tr>
                  {sheet.heads.map((h) => <th key={h} scope="col" className={`${cell} font-bold`}>{h}</th>)}
                  <th scope="col" className={`${cell} w-44 font-bold`}>कृती</th>
                </tr>
              </thead>
              <tbody>
                {t.list.map((r, i) => (
                  <tr key={r.id}>
                    <td className={cell}>{toMarathiDigits(i + 1)}</td>
                    <td className={cell}>
                      {sheet.table.name(r)}
                      {(!r.isActive || r.pending) && <span className="ml-2 inline-block align-middle"><StatusBadge active={r.isActive} pending={r.pending} /></span>}
                    </td>
                    {sheet.table.figures(r).map((v, j) => <td key={j} className={`${cell} tabular-nums`}>{j ? two(v) : (v === null && sheet.table.fallback?.(r)) || whole(v)}</td>)}
                    <td className={`${cell} py-1`}><RowActions module={module} row={r} onView={onView} onEdit={onEdit} onToggle={onToggle} onDelete={onDelete} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button className="mt-3" variant="secondary" icon={FileSpreadsheet} onClick={() => save(t)}>Export Excel</Button>
        </section>
      ))}
    </Card>
  );
}
