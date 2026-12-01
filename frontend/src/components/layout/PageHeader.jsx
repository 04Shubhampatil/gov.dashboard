/** Page title block: title (2xl), optional English subtitle/description and right-aligned actions. */
export default function PageHeader({ title, subtitle, description, actions }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">{title}</h1>
        {(subtitle || description) && (
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {subtitle && <span className="font-medium text-slate-600 dark:text-slate-300">{subtitle}</span>}
            {subtitle && description && ' · '}
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
