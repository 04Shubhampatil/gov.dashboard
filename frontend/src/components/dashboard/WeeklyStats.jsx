import { CalendarRange, Database, Landmark, LogIn, UserPlus } from 'lucide-react';
import { Delta, IconBadge, Panel, PanelHeader, Shimmer } from './primitives';
import { change, n } from './format';

/** Last 7 days vs the 7 before, one compact row per metric. */
export default function WeeklyStats({ d, loading, className }) {
  const w = d.weekly;
  const rows = [
    { icon: LogIn, tone: 'blue', k: 'लॉगिन', en: 'Sign-ins', ...w.logins },
    { icon: UserPlus, tone: 'purple', k: 'नवीन वापरकर्ते', en: 'New users', ...w.users },
    { icon: Landmark, tone: 'green', k: 'नवीन ग्रामपंचायती', en: 'New Gram Panchayats', ...w.grampanchayats },
    { icon: Database, tone: 'amber', k: 'नवीन मास्टर नोंदी', en: 'New master entries', ...w.masterEntries },
  ];

  return (
    <Panel aria-labelledby="weekly-title" className={className}>
      <PanelHeader id="weekly-title" icon={CalendarRange} tone="slate" title="साप्ताहिक आकडेवारी" subtitle="मागील ७ दिवस विरुद्ध त्याआधीचे ७ दिवस" />
      <ul className="flex flex-1 flex-col justify-evenly px-5 pt-2 pb-3">
        {rows.map((r) => (
          <li key={r.en} className="flex items-center gap-3 border-b border-ad-border/70 py-3 last:border-0">
            <IconBadge icon={r.icon} tone={r.tone} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-medium text-ad-text">{r.k}</p>
              <p className="text-[11.5px] text-ad-muted">
                आधीचा आठवडा <span className="tabular-nums">{n(r.lastWeek)}</span>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Delta value={change(r.thisWeek, r.lastWeek)} />
              {loading ? <Shimmer className="h-6 w-8" /> : <span className="min-w-[2ch] text-right text-xl font-bold text-ad-text tabular-nums">{n(r.thisWeek)}</span>}
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
