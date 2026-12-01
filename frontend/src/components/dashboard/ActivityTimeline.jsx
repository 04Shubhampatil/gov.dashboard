import { Link } from 'react-router-dom';
import { Activity, Landmark, LogIn, UserPlus } from 'lucide-react';
import cn from '../ui/cn';
import { EmptyNote, Panel, PanelHeader, Shimmer } from './primitives';
import { relTime } from './format';

const KIND = {
  user: { icon: UserPlus, dot: 'bg-violet-50 text-ad-purple ring-violet-100', verb: 'नवीन वापरकर्ता नोंदणी', tag: 'नोंदणी' },
  grampanchayat: { icon: Landmark, dot: 'bg-emerald-50 text-ad-success ring-emerald-100', verb: 'ग्रामपंचायत जोडली', tag: 'ग्रामपंचायत' },
  login: { icon: LogIn, dot: 'bg-blue-50 text-ad-primary ring-blue-100', verb: 'लॉगिन केले', tag: 'लॉगिन' },
};

/** Latest registrations, new Gram Panchayats and sign-ins, newest first. */
export default function ActivityTimeline({ d, loading, can, className }) {
  const items = d.activity;
  const linkFor = (a) => {
    if (a.type === 'grampanchayat' && can('grampanchayat', 'list')) return `/masters/grampanchayat/${a.id}/users`;
    if (a.type === 'user' && can('users', 'list')) return '/masters/users';
    return null;
  };

  return (
    <Panel aria-labelledby="activity-title" className={className}>
      <PanelHeader id="activity-title" icon={Activity} tone="slate" title="अलीकडील क्रियाकलाप" subtitle="नवीन नोंदणी, ग्रामपंचायती आणि लॉगिन" />
      <div className="flex-1 px-5 pt-4 pb-5">
        {loading ? (
          <Shimmer className="h-56 w-full" />
        ) : !items.length ? (
          <EmptyNote>अद्याप कोणताही क्रियाकलाप नाही</EmptyNote>
        ) : (
          <ol className="relative">
            {items.map((a, i) => {
              const k = KIND[a.type] || KIND.login;
              const to = linkFor(a);
              const meta = [a.subtitle, a.lgdCode && `LGD ${a.lgdCode}`, a.device && a.device !== 'web' ? a.device : null].filter(Boolean).join(' · ');
              return (
                <li key={`${a.type}-${a.id}`} className="relative flex gap-3 pb-4 last:pb-0">
                  {i < items.length - 1 && <span className="absolute top-8 bottom-0 left-[15px] w-px bg-ad-border" aria-hidden="true" />}
                  <span className={cn('relative flex size-8 shrink-0 items-center justify-center rounded-full ring-4 ring-white', k.dot)}>
                    <k.icon className="size-3.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1 pt-0.5">
                    <div className="flex items-start justify-between gap-3">
                      <p className="min-w-0 text-[13.5px] leading-snug text-ad-text">
                        <span className="font-semibold">{a.title}</span> <span className="text-ad-muted">{k.verb}</span>
                      </p>
                      <time dateTime={a.at} title={new Date(a.at).toLocaleString('en-IN')} className="shrink-0 text-[11.5px] whitespace-nowrap text-ad-muted">
                        {relTime(a.at)}
                      </time>
                    </div>
                    {(meta || to) && (
                      <p className="mt-0.5 truncate text-xs text-ad-muted">
                        {meta}
                        {to && (
                          <Link to={to} className="ml-2 font-medium text-ad-primary hover:text-blue-700">
                            पहा
                          </Link>
                        )}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </Panel>
  );
}
