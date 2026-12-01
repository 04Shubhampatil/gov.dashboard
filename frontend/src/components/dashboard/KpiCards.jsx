import { Link } from 'react-router-dom';
import { Area, AreaChart, ResponsiveContainer } from 'recharts';
import { Clock, Landmark, UserCheck, Users } from 'lucide-react';
import cn from '../ui/cn';
import { Delta, IconBadge, Shimmer } from './primitives';
import { C, change, n } from './format';

/** A flat zero line says nothing; draw the sparkline only when there is history. */
const hasHistory = (values) => values?.some((v) => v > 0);

function Sparkline({ values, color, id }) {
  return (
    <div className="absolute right-4 bottom-4 h-10 w-24" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={values.map((v) => ({ v }))} margin={{ top: 2, right: 2, bottom: 2, left: 2 }}>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.22} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area type="monotone" dataKey="v" stroke={color} strokeWidth={1.75} fill={`url(#${id})`} isAnimationActive={false} dot={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function Kpi({ icon, tone, label, value, footer, to, loading, spark }) {
  const showSpark = spark && hasHistory(spark.values);
  const body = (
    <div className="relative flex h-full min-h-[148px] flex-col rounded-xl border border-ad-border bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-colors group-hover:border-slate-300 sm:p-5">
      <div className="flex items-center gap-2.5">
        <IconBadge icon={icon} tone={tone} size="sm" />
        <p className="text-[13px] font-medium text-ad-muted">{label}</p>
      </div>
      <div className="mt-3">
        {loading ? <Shimmer className="h-9 w-20" /> : <p className="text-[32px] leading-none font-bold tracking-tight text-ad-text tabular-nums">{value}</p>}
      </div>
      <div className={cn('mt-auto pt-3 text-xs text-ad-muted', showSpark && 'pr-28')}>{footer}</div>
      {showSpark && <Sparkline {...spark} />}
    </div>
  );
  return to ? (
    <Link to={to} className="group block h-full rounded-xl focus-visible:ring-2 focus-visible:ring-ad-primary/40 focus-visible:outline-none">
      {body}
    </Link>
  ) : (
    body
  );
}

/** Comparison line: badge + caption when the previous month has data, otherwise the plain monthly count. */
function MonthCompare({ now, prev }) {
  const delta = change(now, prev);
  return delta === null ? (
    <span>
      या महिन्यात <span className="font-semibold text-ad-text">+{n(now)}</span> नवीन
    </span>
  ) : (
    <span className="flex flex-wrap items-center gap-1.5">
      <Delta value={delta} /> मागील महिन्याच्या तुलनेत
    </span>
  );
}

/** The four headline numbers. */
export default function KpiCards({ d, loading, can }) {
  const gpSeries = d.monthly.map((m) => m.gps);
  const userSeries = d.monthly.map((m) => m.users);

  return (
    <section aria-label="मुख्य आकडेवारी" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Kpi
        icon={Landmark}
        tone="green"
        label="ग्रामपंचायती"
        value={n(d.grampanchayats)}
        loading={loading}
        to={can('grampanchayat', 'list') ? '/masters/grampanchayat' : undefined}
        footer={<MonthCompare now={d.thisMonth.gps} prev={d.lastMonth.gps} />}
        spark={{ values: gpSeries, color: C.green, id: 'spark-gps' }}
      />
      <Kpi
        icon={Users}
        tone="purple"
        label="एकूण वापरकर्ते"
        value={n(d.users)}
        loading={loading}
        to={can('users', 'list') ? '/masters/users' : undefined}
        footer={<MonthCompare now={d.thisMonth.users} prev={d.lastMonth.users} />}
        spark={{ values: userSeries, color: C.purple, id: 'spark-users' }}
      />
      <Kpi
        icon={UserCheck}
        tone="blue"
        label="सक्रिय वापरकर्ते"
        value={n(d.active)}
        loading={loading}
        footer={
          <div>
            <div className="mb-1.5 flex justify-between">
              <span>एकूणपैकी</span>
              <span className="font-semibold text-ad-text tabular-nums">{n(d.activePct)}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={d.activePct} aria-valuemin={0} aria-valuemax={100} aria-label="सक्रिय वापरकर्ते टक्केवारी">
              <div className="h-full rounded-full bg-ad-primary" style={{ width: `${d.activePct}%` }} />
            </div>
          </div>
        }
      />
      <Kpi
        icon={Clock}
        tone="amber"
        label="पडताळणी प्रलंबित"
        value={n(d.pending)}
        loading={loading}
        footer={
          <span className={cn('flex items-center gap-1.5')}>
            <span className={cn('size-1.5 rounded-full', d.pending ? 'bg-ad-warning' : 'bg-ad-success')} aria-hidden="true" />
            {d.pending ? `${n(d.verified)} पडताळलेले · ${n(d.verifiedPct)}%` : 'सर्व वापरकर्ते पडताळलेले'}
          </span>
        }
      />
    </section>
  );
}
