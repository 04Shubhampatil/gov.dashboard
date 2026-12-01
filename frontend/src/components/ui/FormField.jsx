import { AlertCircle } from 'lucide-react';
import cn from './cn';

/** Label + control + helper/error text. Pass the control as children; `id` links the label. */
export default function FormField({ id, label, hint, required, error, className, children }) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && (
        <label htmlFor={id} className="text-sm font-medium text-slate-700 dark:text-slate-300">
          {label}
          {required && (
            <span className="ml-0.5 text-rose-500" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      {children}
      {error ? (
        <p id={id ? `${id}-error` : undefined} role="alert" className="flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400">
          <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
          {String(error).replace(/^\*/, '')}
        </p>
      ) : hint ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">{hint}</p>
      ) : null}
    </div>
  );
}
