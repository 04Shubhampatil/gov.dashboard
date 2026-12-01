import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Minus } from 'lucide-react';
import cn from '../ui/cn';
import { mr, n } from './format';

/** White panel used by every dashboard section. */
export function Panel({ as: Tag = 'section', className, children, ...rest }) {
  return (
    <Tag className={cn('flex min-w-0 flex-col rounded-xl border border-ad-border bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]', className)} {...rest}>
      {children}
    </Tag>
  );
}

const TONES = {
  blue: 'bg-blue-50 text-ad-primary',
  green: 'bg-emerald-50 text-ad-success',
  purple: 'bg-violet-50 text-ad-purple',
  amber: 'bg-amber-50 text-amber-600',
  slate: 'bg-slate-100 text-slate-600',
};

export function IconBadge({ icon: Icon, tone = 'slate', size = 'md', className }) {
  return (
    <span className={cn('flex shrink-0 items-center justify-center rounded-lg', size === 'sm' ? 'size-8' : 'size-9', TONES[tone], className)}>
      <Icon className={size === 'sm' ? 'size-4' : 'size-[18px]'} aria-hidden="true" />
    </span>
  );
}

/** Section heading: icon, Marathi title, short English/sub line, optional action on the right. */
export function PanelHeader({ icon, tone, title, subtitle, action, id }) {
  return (
    <header className="flex items-start justify-between gap-3 px-5 pt-5">
      <div className="flex min-w-0 items-center gap-3">
        {icon && <IconBadge icon={icon} tone={tone} />}
        <div className="min-w-0">
          <h2 id={id} className="text-[15px] leading-snug font-semibold text-ad-text">
            {title}
          </h2>
          {subtitle && <p className="text-xs text-ad-muted">{subtitle}</p>}
        </div>
      </div>
      {action}
    </header>
  );
}

/** Text link action shown in panel headers. */
export function PanelLink({ to, children }) {
  return (
    <Link to={to} className="inline-flex shrink-0 items-center gap-1 rounded-md text-[13px] font-medium text-ad-primary hover:text-blue-700 focus-visible:ring-2 focus-visible:ring-ad-primary/40 focus-visible:outline-none">
      {children}
      <ArrowRight className="size-3.5" aria-hidden="true" />
    </Link>
  );
}

/** Up/down/flat change badge. Renders nothing when there is no earlier value to compare. */
export function Delta({ value, className }) {
  if (value === null || value === undefined) return null;
  const Icon = value > 0 ? ArrowUpRight : value < 0 ? ArrowDownRight : Minus;
  const tone = value > 0 ? 'bg-emerald-50 text-emerald-700' : value < 0 ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-ad-muted';
  return (
    <span className={cn('inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11.5px] font-semibold tabular-nums', tone, className)}>
      <Icon className="size-3" aria-hidden="true" />
      {value > 0 ? '+' : ''}
      {mr(value)}%
    </span>
  );
}

/** Recharts tooltip with Marathi labels and digits. */
export function ChartTooltip({ active, payload, label, labels, title }) {
  if (!active || !payload?.length) return null;
  const heading = title ? title(payload[0].payload) : label;
  return (
    <div className="min-w-[140px] rounded-lg border border-ad-border bg-white px-3 py-2 text-xs shadow-lg">
      {heading && <p className="mb-1.5 font-semibold text-ad-text">{heading}</p>}
      <ul className="space-y-1">
        {payload.map((p) => (
          <li key={p.dataKey} className="flex items-center justify-between gap-4 text-ad-muted">
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-full" style={{ background: p.color || p.payload?.fill }} aria-hidden="true" />
              {labels?.[p.dataKey] || p.name}
            </span>
            <span className="font-semibold text-ad-text tabular-nums">{n(p.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Placeholder block while the summary loads. */
export function Shimmer({ className }) {
  return <div className={cn('animate-pulse rounded-md bg-slate-100', className)} aria-hidden="true" />;
}

/** Quiet empty-state line inside a panel. */
export function EmptyNote({ children, className }) {
  return <p className={cn('py-8 text-center text-sm text-ad-muted', className)}>{children}</p>;
}
