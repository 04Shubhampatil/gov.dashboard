import { Card } from '../ui';

/** Plain report table. `heads` = [label | { label, n: true }] (n = right-aligned number); `rows`/`total` = arrays of cells. */
export default function ReportTable({ caption, heads, rows, total, minWidth = 900, rowKey }) {
  const n = heads.map((h) => (h.n ? 'text-right tabular-nums' : ''));
  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm" style={{ minWidth }}>
          <caption className="sr-only">{caption}</caption>
          <thead className="bg-slate-50 text-left text-xs text-slate-500">
            <tr>{heads.map((h, i) => <th key={i} scope="col" className={`px-3 py-2.5 font-medium ${n[i]}`}>{h.label ?? h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r, i) => (
              <tr key={rowKey ? rowKey(i) : i} className="align-top">{r.map((c, j) => <td key={j} className={`px-3 py-2.5 ${n[j]}`}>{c ?? '—'}</td>)}</tr>
            ))}
          </tbody>
          {total && (
            <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-slate-900">
              <tr>{total.map((c, j) => <td key={j} className={`px-3 py-3 ${n[j]}`}>{c}</td>)}</tr>
            </tfoot>
          )}
        </table>
      </div>
    </Card>
  );
}

/** Row of small figures above a report. `items` = [[label, value]] */
export function Figures({ items }) {
  return (
    <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {items.map(([label, value]) => (
        <Card key={label} className="p-4">
          <p className="text-xs font-medium text-slate-500">{label}</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{value ?? '—'}</p>
        </Card>
      ))}
    </div>
  );
}
