import { Table2 } from 'lucide-react';
import cn from '../ui/cn';
import { EmptyNote, Panel, PanelHeader, PanelLink, Shimmer } from './primitives';
import { n, pct } from './format';

function Status({ total, active }) {
  const inactive = total - active;
  return inactive === 0 ? (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
      <span className="size-1.5 rounded-full bg-ad-success" aria-hidden="true" />
      सर्व सक्रिय
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
      <span className="size-1.5 rounded-full bg-ad-warning" aria-hidden="true" />
      {n(inactive)} निष्क्रिय
    </span>
  );
}

function Coverage({ covered, total }) {
  const p = pct(covered, total);
  return (
    <div className="flex items-center gap-2.5">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100 sm:w-28" role="progressbar" aria-valuenow={p} aria-valuemin={0} aria-valuemax={100} aria-label="वापरकर्ता व्याप्ती">
        <div className={cn('h-full rounded-full', p >= 75 ? 'bg-ad-success' : p >= 40 ? 'bg-ad-primary' : 'bg-blue-300')} style={{ width: `${p}%` }} />
      </div>
      <span className="text-xs whitespace-nowrap text-ad-muted tabular-nums">
        <span className="font-semibold text-ad-text">{n(p)}%</span> · {n(covered)}/{n(total)}
      </span>
    </div>
  );
}

/** Top districts by number of Gram Panchayats, with how many of their GPs have users. */
export default function DistrictTable({ d, loading, can, className }) {
  const rows = d.districts;
  const totals = rows.reduce((t, r) => ({ gps: t.gps + r.grampanchayats, active: t.active + r.activeGrampanchayats, covered: t.covered + r.gpsWithUsers, users: t.users + r.users }), { gps: 0, active: 0, covered: 0, users: 0 });
  const th = 'px-4 py-2.5 text-[11.5px] font-medium text-ad-muted';

  return (
    <Panel aria-labelledby="district-title" className={className}>
      <PanelHeader
        id="district-title"
        icon={Table2}
        tone="blue"
        title="जिल्हानिहाय आकडेवारी"
        subtitle="ग्रामपंचायती आणि वापरकर्ता व्याप्ती"
        action={can('grampanchayat', 'list') && <PanelLink to="/masters/grampanchayat">सर्व पहा</PanelLink>}
      />
      <div className="mt-4 flex-1">
        {loading ? (
          <Shimmer className="mx-5 mb-5 h-44" />
        ) : !rows.length ? (
          <EmptyNote>अद्याप ग्रामपंचायती नोंदलेल्या नाहीत</EmptyNote>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-sm">
              <caption className="sr-only">District-wise Gram Panchayats, status and user coverage</caption>
              <thead className="border-y border-ad-border bg-ad-bg/70">
                <tr>
                  <th scope="col" className={cn(th, 'pl-5 text-left')}>जिल्हा</th>
                  <th scope="col" className={cn(th, 'text-right')}>ग्रामपंचायती</th>
                  <th scope="col" className={cn(th, 'text-left')}>नोंदणी स्थिती</th>
                  <th scope="col" className={cn(th, 'text-left')}>वापरकर्ता व्याप्ती</th>
                  <th scope="col" className={cn(th, 'pr-5 text-right')}>वापरकर्ते</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ad-border/70">
                {rows.map((r) => (
                  <tr key={r.districtId} className="transition-colors hover:bg-ad-bg/60">
                    <th scope="row" className="py-2.5 pr-4 pl-5 text-left font-normal">
                      <span className="block font-medium text-ad-text">{r.nameMr || r.nameEn}</span>
                      {r.nameMr && <span className="block text-[11px] text-ad-muted">{r.nameEn}</span>}
                    </th>
                    <td className="px-4 py-2.5 text-right font-semibold text-ad-text tabular-nums">{n(r.grampanchayats)}</td>
                    <td className="px-4 py-2.5">
                      <Status total={r.grampanchayats} active={r.activeGrampanchayats} />
                    </td>
                    <td className="px-4 py-2.5">
                      <Coverage covered={r.gpsWithUsers} total={r.grampanchayats} />
                    </td>
                    <td className="py-2.5 pr-5 pl-4 text-right font-semibold text-ad-text tabular-nums">{n(r.users)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-ad-border bg-ad-bg/50 text-[13px]">
                <tr>
                  <th scope="row" className="py-2.5 pr-4 pl-5 text-left font-semibold text-ad-text">
                    एकूण <span className="font-normal text-ad-muted">({n(rows.length)} जिल्हे)</span>
                  </th>
                  <td className="px-4 py-2.5 text-right font-bold text-ad-text tabular-nums">{n(totals.gps)}</td>
                  <td className="px-4 py-2.5 text-xs text-ad-muted">{n(totals.active)} सक्रिय</td>
                  <td className="px-4 py-2.5">
                    <Coverage covered={totals.covered} total={totals.gps} />
                  </td>
                  <td className="py-2.5 pr-5 pl-4 text-right font-bold text-ad-text tabular-nums">{n(totals.users)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </Panel>
  );
}
