import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import cn from './cn';

function pageList(page, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const set = new Set([1, pages, page - 1, page, page + 1]);
  const list = [...set].filter((p) => p >= 1 && p <= pages).sort((a, b) => a - b);
  const out = [];
  list.forEach((p, i) => {
    if (i && p - list[i - 1] > 1) out.push('…' + p);
    out.push(p);
  });
  return out;
}

export default function Pagination({ page, pages, onChange }) {
  const btn = 'inline-flex size-8 items-center justify-center rounded-lg text-sm transition-colors disabled:pointer-events-none disabled:opacity-40';
  const idle = 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800';
  return (
    <nav aria-label="Pagination" className="flex items-center gap-1">
      <button type="button" className={cn(btn, idle)} onClick={() => onChange(1)} disabled={page <= 1} aria-label="पहिले पान (First page)">
        <ChevronsLeft className="size-4" aria-hidden="true" />
      </button>
      <button type="button" className={cn(btn, idle)} onClick={() => onChange(page - 1)} disabled={page <= 1} aria-label="मागील पान (Previous page)">
        <ChevronLeft className="size-4" aria-hidden="true" />
      </button>
      <span className="hidden items-center gap-1 sm:flex">
        {pageList(page, pages).map((p) =>
          typeof p === 'string' ? (
            <span key={p} className="px-1 text-slate-400">
              …
            </span>
          ) : (
            <button
              key={p}
              type="button"
              onClick={() => onChange(p)}
              aria-current={p === page ? 'page' : undefined}
              className={cn(btn, 'min-w-8 px-2 tabular-nums', p === page ? 'bg-brand-600 font-medium text-white' : idle)}
            >
              {p}
            </button>
          )
        )}
      </span>
      <span className="px-2 text-sm text-slate-500 tabular-nums sm:hidden">
        {page} / {pages}
      </span>
      <button type="button" className={cn(btn, idle)} onClick={() => onChange(page + 1)} disabled={page >= pages} aria-label="पुढील पान (Next page)">
        <ChevronRight className="size-4" aria-hidden="true" />
      </button>
      <button type="button" className={cn(btn, idle)} onClick={() => onChange(pages)} disabled={page >= pages} aria-label="शेवटचे पान (Last page)">
        <ChevronsRight className="size-4" aria-hidden="true" />
      </button>
    </nav>
  );
}
