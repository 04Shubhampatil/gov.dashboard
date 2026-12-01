import cn from './ui/cn';

/** Read-only key/value grid used in "view" drawers. `items` = [{ label, value, full? }] */
export default function DetailList({ items }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2">
      {items.map((it) => (
        <div key={it.label} className={cn('min-w-0', it.full && 'sm:col-span-2')}>
          <dt className="text-xs font-medium tracking-wide text-slate-500 uppercase dark:text-slate-400">{it.label}</dt>
          <dd className="mt-1 text-sm break-words text-slate-900 dark:text-slate-100">
            {it.value === null || it.value === undefined || it.value === '' ? <span className="text-slate-400">—</span> : it.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
