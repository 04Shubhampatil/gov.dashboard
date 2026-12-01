import { Building2, Landmark, Map, MapPin, Network, Users } from 'lucide-react';
import { Panel, PanelHeader, PanelLink, Shimmer } from './primitives';
import { mr, n } from './format';

/** Administrative coverage: divisions → districts → blocks → GPs, plus two ratios. */
export default function GeoCoverage({ d, loading, can, className }) {
  const gpsPerBlock = d.geo.blocks ? (d.grampanchayats / d.geo.blocks).toFixed(1) : '0';
  const usersPerGp = d.grampanchayats ? (d.users / d.grampanchayats).toFixed(2) : '0';
  const items = [
    { icon: Map, k: 'विभाग', en: 'Divisions', v: n(d.geo.divisions) },
    { icon: Building2, k: 'जिल्हे', en: 'Districts', v: n(d.geo.districts) },
    { icon: MapPin, k: 'तालुके', en: 'Blocks', v: n(d.geo.blocks) },
    { icon: Network, k: 'ग्रामपंचायती', en: 'Gram Panchayats', v: n(d.grampanchayats) },
    { icon: Landmark, k: 'ग्रा.पं. / तालुका', en: 'Avg GPs per block', v: mr(gpsPerBlock) },
    { icon: Users, k: 'वापरकर्ते / ग्रा.पं.', en: 'Avg users per GP', v: mr(usersPerGp) },
  ];

  return (
    <Panel aria-labelledby="geo-title" className={className}>
      <PanelHeader
        id="geo-title"
        icon={Map}
        tone="slate"
        title="भौगोलिक व्याप्ती"
        subtitle="महाराष्ट्रातील प्रशासकीय व्याप्ती"
        action={can('grampanchayat', 'list') && <PanelLink to="/masters/grampanchayat">ग्रामपंचायत यादी</PanelLink>}
      />
      <dl className="m-5 mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-ad-border bg-ad-border sm:grid-cols-3 xl:grid-cols-6">
        {items.map((x) => (
          <div key={x.en} className="bg-white px-4 py-3.5">
            <dt className="flex items-center gap-1.5 text-xs text-ad-muted">
              <x.icon className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{x.k}</span>
            </dt>
            <dd className="mt-1.5 text-[22px] leading-none font-bold text-ad-text tabular-nums">{loading ? <Shimmer className="h-6 w-12" /> : x.v}</dd>
            <p className="mt-1 text-[11px] text-slate-400">{x.en}</p>
          </div>
        ))}
      </dl>
    </Panel>
  );
}
