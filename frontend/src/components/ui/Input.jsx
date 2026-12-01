import { forwardRef } from 'react';
import cn from './cn';

export const fieldBase =
  'block w-full rounded-lg border bg-white text-sm text-slate-900 placeholder:text-slate-400 shadow-sm transition-colors ' +
  'focus:outline-none focus:ring-4 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 ' +
  'dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:disabled:bg-slate-800/60';

export const fieldState = (error) =>
  error
    ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15 dark:border-rose-500/70'
    : 'border-slate-200 focus:border-brand-500 focus:ring-brand-500/15 dark:border-slate-700 dark:focus:border-brand-400';

export const Input = forwardRef(function Input({ error, className, icon: Icon, ...rest }, ref) {
  if (Icon) {
    return (
      <div className="relative">
        <Icon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input ref={ref} aria-invalid={error ? 'true' : undefined} className={cn(fieldBase, fieldState(error), 'h-10 pr-3 pl-9', className)} {...rest} />
      </div>
    );
  }
  return <input ref={ref} aria-invalid={error ? 'true' : undefined} className={cn(fieldBase, fieldState(error), 'h-10 px-3', className)} {...rest} />;
});

export const Textarea = forwardRef(function Textarea({ error, className, rows = 3, ...rest }, ref) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      aria-invalid={error ? 'true' : undefined}
      className={cn(fieldBase, fieldState(error), 'px-3 py-2', className)}
      {...rest}
    />
  );
});

/** Native select styled like the inputs. `options` = [{ value, label }] */
export const NativeSelect = forwardRef(function NativeSelect({ error, className, options = [], placeholder, ...rest }, ref) {
  return (
    <select ref={ref} aria-invalid={error ? 'true' : undefined} className={cn(fieldBase, fieldState(error), 'h-10 pr-8 pl-3', className)} {...rest}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
});
