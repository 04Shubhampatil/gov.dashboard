import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Users } from 'lucide-react';
import { ChartTooltip, EmptyNote, Panel, PanelHeader, PanelLink, Shimmer } from './primitives';
import { C, mr, n } from './format';

/** Users per role — one colour, values printed at the bar ends. */
export default function RolesChart({ d, loading, can, className }) {
  const roles = d.byRole;
  const withUsers = roles.filter((r) => r.count > 0).length;
  const top = roles[0];

  return (
    <Panel aria-labelledby="roles-title" className={className}>
      <PanelHeader
        id="roles-title"
        icon={Users}
        tone="amber"
        title="भूमिकेनुसार वापरकर्ते"
        subtitle={roles.length ? `${mr(withUsers)} / ${mr(roles.length)} भूमिकांमध्ये वापरकर्ते${top?.count ? ` · सर्वाधिक: ${top.name}` : ''}` : 'Users by role'}
        action={can('privileges', 'list') && <PanelLink to="/privileges">Privileges</PanelLink>}
      />
      <div className="flex-1 px-3 pt-3 pb-4">
        {loading ? (
          <Shimmer className="mx-2 h-52" />
        ) : !roles.length ? (
          <EmptyNote>भूमिका उपलब्ध नाहीत</EmptyNote>
        ) : (
          <div style={{ height: Math.max(180, roles.length * 36 + 24) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={roles} layout="vertical" margin={{ top: 0, right: 36, bottom: 0, left: 4 }} barCategoryGap={9}>
                <CartesianGrid stroke={C.grid} strokeDasharray="3 4" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11.5, fill: C.axis }} tickLine={false} axisLine={false} tickFormatter={mr} />
                <YAxis type="category" dataKey="name" width={92} tick={{ fontSize: 13, fill: C.label }} tickLine={false} axisLine={false} />
                <Tooltip content={<ChartTooltip labels={{ count: 'वापरकर्ते' }} title={(p) => `${p.name} · ${p.en}`} />} cursor={{ fill: '#F5F7FB' }} />
                <Bar dataKey="count" fill={C.blue} radius={[0, 4, 4, 0]} maxBarSize={16} isAnimationActive={false} background={{ fill: '#F5F7FB', radius: 4 }}>
                  <LabelList dataKey="count" position="right" offset={8} formatter={n} style={{ fontSize: 12, fontWeight: 600, fill: C.label }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </Panel>
  );
}
