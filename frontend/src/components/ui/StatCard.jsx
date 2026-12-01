import { Link } from 'react-router-dom';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { Card } from './Card';
import { Skeleton } from './Feedback';
import cn from './cn';

const ACCENTS = {
  brand: 'bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300',
  emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300',
  amber: 'bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300',
  sky: 'bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-300',
  rose: 'bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-300',
  slate: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
};

/** KPI card: icon, label, value, optional trend (number, % change) and link. */
export default function StatCard({ icon: Icon, label, value, hint, trend, accent = 'brand', to, loading }) {
  const body = (
    <Card className={cn('h-full p-5 transition-shadow', to && 'hover:shadow-pop')}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-slate-500 dark:text-slate-400">{label}</p>
        {Icon && (
          <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl', ACCENTS[accent])}>
            <Icon className="size-[18px]" aria-hidden="true" />
          </span>
        )}
      </div>
      {loading ? <Skeleton className="mt-3 h-8 w-24" /> : <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 tabular-nums dark:text-white">{value}</p>}
      {(hint || trend !== undefined) && (
        <div className="mt-2 flex items-center gap-2 text-xs">
          {trend !== undefined && trend !== null && (
            <span className={cn('inline-flex items-center gap-0.5 font-medium', trend >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>
              {trend >= 0 ? <TrendingUp className="size-3.5" aria-hidden="true" /> : <TrendingDown className="size-3.5" aria-hidden="true" />}
              {Math.abs(trend)}%
            </span>
          )}
          {hint && <span className="text-slate-500 dark:text-slate-400">{hint}</span>}
        </div>
      )}
    </Card>
  );
  return to ? (
    <Link to={to} className="block h-full rounded-2xl">
      {body}
    </Link>
  ) : (
    body
  );
}
