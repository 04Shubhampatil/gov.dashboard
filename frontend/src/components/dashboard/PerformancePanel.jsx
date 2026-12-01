import { ShieldCheck } from 'lucide-react';
import cn from '../ui/cn';
import { Panel, PanelHeader, Shimmer } from './primitives';
import { C, n } from './format';

/** SVG progress ring — crisp at any size, no chart library needed. */
function Ring({ value, size = 140, stroke = 12 }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={C.track} strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={C.green}
        strokeWidth={stroke}
        strokeLinecap={value > 0 ? 'round' : 'butt'}
        strokeDasharray={c}
        strokeDashoffset={c * (1 - value / 100)}
      />
    </svg>
  );
}

function Metric({ dot, label, value, sub }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-xs text-ad-muted">
        <span className={cn('size-2 shrink-0 rounded-full', dot)} aria-hidden="true" />
        {label}
      </dt>
      <dd className="mt-0.5 flex items-baseline gap-1.5">
        <span className="text-lg leading-tight font-bold text-ad-text tabular-nums">{value}</span>
        {sub && <span className="text-[11px] text-ad-muted tabular-nums">{sub}</span>}
      </dd>
    </div>
  );
}

/** Active vs inactive users, plus verification status. */
export default function PerformancePanel({ d, loading, className }) {
  return (
    <Panel aria-labelledby="perf-title" className={className}>
      <PanelHeader id="perf-title" icon={ShieldCheck} tone="green" title="Performance" subtitle="वापरकर्ता सक्रियता" />
      <div className="flex flex-1 flex-col items-center gap-5 px-5 pt-4 pb-5 sm:flex-row xl:flex-col 2xl:flex-row">
        <div className="relative shrink-0" role="img" aria-label={`सक्रिय वापरकर्ते ${d.activePct}%`}>
          {loading ? <Shimmer className="size-[140px] rounded-full" /> : <Ring value={d.activePct} />}
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[28px] leading-none font-bold text-ad-text tabular-nums">{n(d.activePct)}%</span>
            <span className="mt-1 text-xs text-ad-muted">सक्रिय</span>
          </div>
        </div>
        <div className="w-full min-w-0">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3.5">
            <Metric dot="bg-ad-success" label="सक्रिय" value={n(d.active)} />
            <Metric dot="bg-slate-300" label="निष्क्रिय" value={n(d.inactive)} />
            <Metric dot="bg-ad-primary" label="पडताळलेले" value={n(d.verified)} sub={`${n(d.verifiedPct)}%`} />
            <Metric dot="bg-ad-warning" label="प्रलंबित" value={n(d.pending)} />
          </dl>
          <p className="mt-4 border-t border-ad-border pt-3 text-xs text-ad-muted">
            एकूण <span className="font-semibold text-ad-text">{n(d.users)}</span> ग्रामपंचायत वापरकर्ते
          </p>
        </div>
      </div>
    </Panel>
  );
}
