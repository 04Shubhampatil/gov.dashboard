import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { UserPlus } from 'lucide-react';
import { ChartTooltip, Delta, Panel, PanelHeader, PanelLink, Shimmer } from './primitives';
import { C, change, mr, n } from './format';

function Series({ color, label, total }) {
  return (
    <div className="flex items-center gap-2">
      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} aria-hidden="true" />
      <span className="text-xs text-ad-muted">{label}</span>
      <span className="text-xs font-semibold text-ad-text tabular-nums">{n(total)}</span>
    </div>
  );
}

/** Monthly new users vs new Gram Panchayats (last 6 months). */
export default function RegistrationsChart({ d, loading, can, className }) {
  const delta = change(d.thisMonth.users, d.lastMonth.users);
  return (
    <Panel aria-labelledby="reg-title" className={className}>
      <PanelHeader
        id="reg-title"
        icon={UserPlus}
        tone="blue"
        title="नवीन वापरकर्ते व ग्रामपंचायती"
        subtitle="मासिक नोंदणी · मागील ६ महिने"
        action={can('users', 'list') && <PanelLink to="/masters/users">View Details</PanelLink>}
      />

      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 px-5 pt-4">
        <div className="flex items-end gap-6">
          <div>
            <p className="text-xs text-ad-muted">चालू महिन्यात नवीन वापरकर्ते</p>
            <div className="mt-0.5 flex items-center gap-2">
              <span className="text-2xl leading-none font-bold text-ad-text tabular-nums">{n(d.thisMonth.users)}</span>
              <Delta value={delta} />
            </div>
          </div>
          <div className="border-l border-ad-border pl-6">
            <p className="text-xs text-ad-muted">चालू महिन्यात नवीन ग्रामपंचायती</p>
            <p className="mt-0.5 text-2xl leading-none font-bold text-ad-text tabular-nums">{n(d.thisMonth.gps)}</p>
          </div>
        </div>
        <div className="flex items-center gap-4" aria-label="Legend">
          <Series color={C.blue} label="वापरकर्ते" total={d.sixMonths.users} />
          <Series color={C.green} label="ग्रामपंचायती" total={d.sixMonths.gps} />
        </div>
      </div>

      <div className="h-[240px] px-2 pt-3 pb-3">
        {loading ? (
          <Shimmer className="mx-3 h-full" />
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={d.monthly} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id="reg-users" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={C.blue} stopOpacity={0.16} />
                  <stop offset="100%" stopColor={C.blue} stopOpacity={0} />
                </linearGradient>
                <linearGradient id="reg-gps" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={C.green} stopOpacity={0.1} />
                  <stop offset="100%" stopColor={C.green} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={C.grid} strokeDasharray="3 4" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: C.axis }} tickLine={false} axisLine={{ stroke: C.grid }} dy={6} />
              <YAxis allowDecimals={false} width={36} tick={{ fontSize: 12, fill: C.axis }} tickLine={false} axisLine={false} tickFormatter={mr} />
              <Tooltip
                content={<ChartTooltip labels={{ users: 'नवीन वापरकर्ते', gps: 'नवीन ग्रामपंचायती' }} title={(p) => `${p.label} · ${p.labelEn}`} />}
                cursor={{ stroke: '#CBD5E1', strokeDasharray: 4 }}
              />
              <Area type="monotone" dataKey="gps" stroke={C.green} strokeWidth={2} fill="url(#reg-gps)" isAnimationActive={false} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} />
              <Area type="monotone" dataKey="users" stroke={C.blue} strokeWidth={2.25} fill="url(#reg-users)" isAnimationActive={false} dot={false} activeDot={{ r: 4.5, strokeWidth: 2, stroke: '#fff' }} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </Panel>
  );
}
