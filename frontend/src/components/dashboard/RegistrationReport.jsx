import { Link } from 'react-router-dom';
import { ArrowRight, BarChart3 } from 'lucide-react';
import cn from '../ui/cn';
import { Delta, Panel, PanelHeader, Shimmer } from './primitives';
import { change, n } from './format';

function Cell({ value, delta, strong }) {
  return (
    <td className="py-2.5 pl-4 text-right whitespace-nowrap">
      <span className="inline-flex items-center justify-end gap-2">
        {delta !== undefined && <Delta value={delta} />}
        <span className={cn('min-w-[2.5ch] tabular-nums', strong ? 'font-bold text-ad-text' : 'font-semibold text-ad-text')}>{n(value)}</span>
      </span>
    </td>
  );
}

/** Registration comparison: weeks, months and the 6-month total. */
export default function RegistrationReport({ d, loading, can, className }) {
  const w = d.weekly;
  const rows = [
    { k: 'मागील ७ दिवस', en: 'Last 7 days', u: w.users.thisWeek, g: w.grampanchayats.thisWeek, du: change(w.users.thisWeek, w.users.lastWeek), dg: change(w.grampanchayats.thisWeek, w.grampanchayats.lastWeek) },
    { k: 'मागील आठवडा', en: 'Previous 7 days', u: w.users.lastWeek, g: w.grampanchayats.lastWeek },
    { k: 'चालू महिना', en: d.thisMonth.labelEn, u: d.thisMonth.users, g: d.thisMonth.gps, du: change(d.thisMonth.users, d.lastMonth.users), dg: change(d.thisMonth.gps, d.lastMonth.gps) },
    { k: 'मागील महिना', en: d.lastMonth.labelEn, u: d.lastMonth.users, g: d.lastMonth.gps },
  ];

  return (
    <Panel aria-labelledby="report-title" className={className}>
      <PanelHeader id="report-title" icon={BarChart3} tone="purple" title="Report" subtitle="नवीन नोंदींची तुलना" />
      <div className="px-5 pt-4">
        {loading ? (
          <Shimmer className="h-48 w-full" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Registration comparison of users and Gram Panchayats</caption>
              <thead>
                <tr className="border-b border-ad-border text-[11.5px] text-ad-muted">
                  <th scope="col" className="pb-2 text-left font-medium">कालावधी</th>
                  <th scope="col" className="pb-2 pl-4 text-right font-medium">वापरकर्ते</th>
                  <th scope="col" className="pb-2 pl-4 text-right font-medium">ग्रामपंचायती</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ad-border/70">
                {rows.map((r) => (
                  <tr key={r.k}>
                    <th scope="row" className="py-2.5 pr-2 text-left font-normal">
                      <span className="block text-[13.5px] font-medium text-ad-text">{r.k}</span>
                      {r.en && <span className="block text-[11px] text-ad-muted">{r.en}</span>}
                    </th>
                    <Cell value={r.u} delta={r.du} />
                    <Cell value={r.g} delta={r.dg} />
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-ad-border">
                  <th scope="row" className="py-2.5 text-left font-normal">
                    <span className="block text-[13.5px] font-semibold text-ad-text">एकूण नोंदी</span>
                    <span className="block text-[11px] text-ad-muted">मागील ६ महिने</span>
                  </th>
                  <Cell value={d.sixMonths.users} strong />
                  <Cell value={d.sixMonths.gps} strong />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
      {can('users', 'list') && (
        <div className="mt-auto flex justify-end px-5 pt-3 pb-5">
          <Link
            to="/masters/users"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-ad-primary px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-ad-primary/40 focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            View Report <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      )}
    </Panel>
  );
}
