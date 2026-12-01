import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { LogIn } from 'lucide-react';
import { ChartTooltip, EmptyNote, Panel, PanelHeader, Shimmer } from './primitives';
import { C, mr, n } from './format';

function Stat({ label, value, sub }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-[11.5px] text-ad-muted">{label}</dt>
      <dd className="mt-0.5 truncate text-lg leading-tight font-bold text-ad-text tabular-nums">
        {value}
        {sub && <span className="ml-1 text-xs font-normal text-ad-muted">{sub}</span>}
      </dd>
    </div>
  );
}

/** Sign-ins per day for the last 7 days. */
export default function SigninsChart({ d, loading, className }) {
  const avg = d.loginTotal / 7;
  const today = d.loginDays[d.loginDays.length - 1];

  return (
    <Panel aria-labelledby="signins-title" className={className}>
      <PanelHeader id="signins-title" icon={LogIn} tone="blue" title="दैनिक लॉगिन" subtitle="मागील ७ दिवसांतील लॉगिन" />
      <dl className="mx-5 mt-4 grid grid-cols-3 gap-4 rounded-lg bg-ad-bg px-4 py-3">
        <Stat label="एकूण (७ दिवस)" value={n(d.loginTotal)} />
        <Stat label="दैनिक सरासरी" value={mr(avg % 1 ? avg.toFixed(1) : avg)} />
        <Stat label="सर्वाधिक" value={d.busiestDay ? d.busiestDay.labelFull : '—'} />
      </dl>
      <div className="min-h-[180px] flex-1 px-2 pt-3 pb-4">
        {loading ? (
          <Shimmer className="mx-3 h-full" />
        ) : !d.loginTotal ? (
          <EmptyNote className="flex h-full items-center justify-center">मागील ७ दिवसांत कोणतेही लॉगिन नाही</EmptyNote>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={d.loginDays} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
              <CartesianGrid stroke={C.grid} strokeDasharray="3 4" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: C.axis }} tickLine={false} axisLine={{ stroke: C.grid }} dy={6} />
              <YAxis allowDecimals={false} width={32} tick={{ fontSize: 12, fill: C.axis }} tickLine={false} axisLine={false} tickFormatter={mr} />
              <Tooltip content={<ChartTooltip labels={{ logins: 'लॉगिन', users: 'वापरकर्ते' }} title={(p) => `${p.labelFull} · ${mr(p.day.slice(8))}/${mr(p.day.slice(5, 7))}`} />} cursor={{ fill: '#F5F7FB' }} />
              <Bar dataKey="logins" radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false}>
                {d.loginDays.map((day) => (
                  <Cell key={day.day} fill={day.day === today?.day ? C.blue : C.blueSoft} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </Panel>
  );
}
