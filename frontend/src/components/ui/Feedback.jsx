import { Inbox } from 'lucide-react';
import cn from './cn';

export function Skeleton({ className }) {
  return <div className={cn('animate-pulse rounded-md bg-slate-200/70 dark:bg-slate-800', className)} aria-hidden="true" />;
}

export function EmptyState({ icon: Icon = Inbox, title = 'माहिती उपलब्ध नाही', description, action, className }) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-14 text-center', className)}>
      <span className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
        <Icon className="size-6" aria-hidden="true" />
      </span>
      <p className="text-sm font-semibold text-slate-900 dark:text-white">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** Simple accessible tabs. `tabs` = [{ key, label, count? }] */
export function Tabs({ tabs, value, onChange, className }) {
  return (
    <div role="tablist" className={cn('inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800', className)}>
      {tabs.map((t) => {
        const active = t.key === value;
        return (
          <button
            key={t.key}
            role="tab"
            type="button"
            aria-selected={active}
            onClick={() => onChange(t.key)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
              active ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white'
            )}
          >
            {t.label}
            {t.count !== undefined && <span className={cn('rounded-full px-1.5 text-xs', active ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300' : 'bg-slate-200 dark:bg-slate-700')}>{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Toggle switch (role="switch"). */
export function Switch({ checked, onChange, label, disabled, size = 'md' }) {
  const dims = size === 'sm' ? 'h-5 w-9' : 'h-6 w-11';
  const knob = size === 'sm' ? 'size-4 data-[on=true]:translate-x-4' : 'size-5 data-[on=true]:translate-x-5';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={Boolean(checked)}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex shrink-0 items-center rounded-full p-0.5 transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        dims,
        checked ? 'bg-brand-600' : 'bg-slate-200 dark:bg-slate-700'
      )}
    >
      <span data-on={Boolean(checked)} className={cn('rounded-full bg-white shadow transition-transform', knob)} />
    </button>
  );
}

export function Checkbox({ checked, indeterminate, onChange, label, className }) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      checked={Boolean(checked)}
      ref={(el) => {
        if (el) el.indeterminate = Boolean(indeterminate) && !checked;
      }}
      onChange={(e) => onChange(e.target.checked)}
      className={cn('size-4 cursor-pointer rounded border-slate-300 accent-brand-600 dark:border-slate-600', className)}
    />
  );
}
