import { Input } from '../ui';

/** Titled block inside long drawer forms. */
export function FormSection({ icon: Icon, title, description, children, aside }) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-2 dark:border-slate-800">
        <div className="flex items-start gap-2.5">
          {Icon && (
            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300">
              <Icon className="size-4" aria-hidden="true" />
            </span>
          )}
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h3>
            {description && <p className="text-xs text-slate-500 dark:text-slate-400">{description}</p>}
          </div>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Read-only auto-calculated value (PAN length, IFSC left …). */
export function DerivedInput({ id, value }) {
  return (
    <Input
      id={id}
      readOnly
      tabIndex={-1}
      value={value === undefined || value === null ? '' : String(value)}
      placeholder="ऑटो-कॅल्क्युलेट"
      className="cursor-default bg-slate-50 font-mono text-slate-600 dark:bg-slate-800/60 dark:text-slate-300"
    />
  );
}
