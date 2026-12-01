import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, RefreshCw } from 'lucide-react';
import heroSrc from '../../assets/dashboard-hero.webp';
import cn from '../ui/cn';
import { Shimmer } from './primitives';
import { greeting, n, timeMr, todayMr } from './format';

/** Compact welcome banner: text and key figures on the left, the government-building photo on the right. */
export default function WelcomeBanner({ name, d, loading, refreshing, loadedAt, onRefresh }) {
  const stats = [
    { k: 'ग्रामपंचायती', v: n(d.grampanchayats) },
    { k: 'वापरकर्ते', v: n(d.users) },
    { k: 'सक्रिय वापरकर्ते', v: `${n(d.activePct)}%` },
  ];

  return (
    <section aria-labelledby="welcome-title" className="relative isolate overflow-hidden rounded-xl border border-ad-border bg-[#EEF5FD]">
      {/* photo sits on the right; a soft wash keeps the text column clean */}
      <img
        src={heroSrc}
        alt=""
        aria-hidden="true"
        className="absolute inset-y-0 right-0 -z-20 h-full w-full object-cover object-[85%_center] sm:w-[78%] md:w-[68%] lg:w-[62%]"
      />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#EEF5FD] from-30% via-[#EEF5FD]/80 via-50% to-transparent to-80% max-sm:from-55% max-sm:via-[#EEF5FD]/95 max-sm:to-[#EEF5FD]/55" aria-hidden="true" />

      <div className="flex flex-col gap-5 px-5 py-6 sm:px-7 sm:py-7 md:max-w-[58%] lg:max-w-[50%]">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <CalendarDays className="size-3.5" aria-hidden="true" />
            {todayMr()}
          </p>
          <h1 id="welcome-title" className="mt-2 text-[26px] leading-tight font-bold tracking-tight text-ad-text sm:text-[28px]">
            {greeting()}, {name}
          </h1>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">ई-ग्राम प्रशासन प्रणालीचा आजचा आढावा — ग्रामपंचायती, वापरकर्ते आणि नोंदणी एका ठिकाणी.</p>
        </div>

        <dl className="grid max-w-[440px] grid-cols-3 overflow-hidden rounded-lg border border-white/70 bg-white/85 shadow-sm backdrop-blur-[2px]">
          {stats.map((x, i) => (
            <div key={x.k} className={cn('px-3.5 py-2.5', i > 0 && 'border-l border-ad-border')}>
              <dt className="truncate text-[11px] font-medium text-ad-muted">{x.k}</dt>
              <dd className="mt-0.5 text-lg leading-tight font-bold text-ad-text tabular-nums">{loading ? <Shimmer className="mt-1 h-5 w-10" /> : x.v}</dd>
            </div>
          ))}
        </dl>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/profile"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-ad-text px-4 text-sm font-semibold text-white transition-colors hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-ad-primary/40 focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            View Profile <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-ad-border bg-white px-3.5 text-sm font-medium text-ad-text transition-colors hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-ad-primary/40 focus-visible:outline-none disabled:opacity-60"
          >
            <RefreshCw className={cn('size-4', refreshing && 'animate-spin')} aria-hidden="true" />
            Refresh
          </button>
          {loadedAt && <span className="text-xs text-slate-500">अद्ययावत {timeMr(loadedAt)}</span>}
        </div>
      </div>
    </section>
  );
}
