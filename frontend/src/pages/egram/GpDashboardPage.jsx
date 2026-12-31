import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Building2, CalendarDays, CheckCircle2, Circle, FileText, Home, IndianRupee, Landmark, Layers, ListChecks, Plus, RefreshCw, Ruler, Smartphone } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useGp, gpPath } from '../../context/GpContext';
import { egramApi } from '../../api/egram';
import heroSrc from '../../assets/dashboard-hero.webp';
import RequireGp from '../../components/egram/RequireGp';
import { EmptyNote, IconBadge, Panel, PanelHeader, PanelLink, Shimmer } from '../../components/dashboard/primitives';
import { greeting, n, relTime, todayMr } from '../../components/dashboard/format';
import { toMarathiDigits } from '../../utils/marathi';
import cn from '../../components/ui/cn';

/** Permission key of each नमुना ८ master (for the checklist links). */
const SETUP_MODULE = { periods: 'legacy-51', wards: 'legacy-49', roads: 'legacy-50', 'tax-rates': 'legacy-53', 'rr-rates': 'legacy-55', 'light-health-rates': 'legacy-52', 'water-rates': 'legacy-54', persons: 'legacy-42' };

const money = (v) => `₹${toMarathiDigits(Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 }))}`;

function Kpi({ icon, tone, label, value, sub, loading }) {
  return (
    <Panel className="p-5">
      <div className="flex items-center gap-3">
        <IconBadge icon={icon} tone={tone} />
        <p className="text-sm font-medium text-ad-muted">{label}</p>
      </div>
      <div className="mt-3 text-[28px] leading-none font-bold text-ad-text tabular-nums">{loading ? <Shimmer className="h-7 w-24" /> : value}</div>
      {sub && <p className="mt-2 text-xs text-ad-muted">{sub}</p>}
    </Panel>
  );
}

function Screen() {
  const { user, can } = useAuth();
  const { gp } = useGp();
  const [d, setD] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    egramApi
      .summary(gp.id)
      .then(setD)
      .catch(setError)
      .finally(() => setLoading(false));
  }, [gp.id]);
  useEffect(load, [load]);

  const t = d?.totals || {};
  const setupDone = d ? d.setup.filter((s) => s.count > 0).length : 0;
  const setupTotal = d?.setup.length || 0;
  const maxWardTax = Math.max(1, ...(d?.byWard || []).map((w) => w.totalTax));
  const totalArea = (d?.byType || []).reduce((s, x) => s + x.areaSqft, 0) || 1;
  const canRegister = can('legacy-44', 'list');
  const canCreate = can('legacy-44', 'create');
  // नमुना ८ entries from the app, only for the lists this user may open
  const pendingEntries = (d?.pendingEntries || []).filter((e) => can(SETUP_MODULE[e.key] || 'legacy-44', 'list'));
  const name = user?.fullName?.split(' ')[0] || user?.username || '';

  return (
    <div className="flex flex-col gap-5 lg:gap-6">
      {/* banner: village identity on the left, the building photo on the right (same look as the admin dashboard) */}
      <section aria-labelledby="gp-title" className="relative isolate overflow-hidden rounded-xl border border-ad-border bg-[#EEF5FD]">
        <img src={heroSrc} alt="" aria-hidden="true" className="absolute inset-y-0 right-0 -z-20 h-full w-full object-cover object-[85%_center] sm:w-[78%] md:w-[60%]" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#EEF5FD] from-35% via-[#EEF5FD]/85 via-55% to-transparent to-85% max-sm:from-60% max-sm:via-[#EEF5FD]/95 max-sm:to-[#EEF5FD]/60" aria-hidden="true" />
        <div className="flex flex-col gap-4 px-5 py-6 sm:px-7 md:max-w-[60%]">
          <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <CalendarDays className="size-3.5" aria-hidden="true" /> {todayMr()}
          </p>
          <div>
            <h1 id="gp-title" className="text-[26px] leading-tight font-bold tracking-tight text-ad-text">
              {greeting()}, {name}
            </h1>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
              <Landmark className="size-4 shrink-0 text-ad-primary" aria-hidden="true" />
              ग्रामपंचायत: <b className="text-ad-text">{gpPath(gp)}</b>
              {gp.lgdCode && <span className="text-slate-500">· LGD {gp.lgdCode}</span>}
            </p>
            <p className="mt-1 text-sm text-slate-600">नमुना ८ कालावधी: <b className="text-ad-text">{d?.currentPeriod ? toMarathiDigits(d.currentPeriod) : loading ? '…' : 'नोंदवलेला नाही'}</b></p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canCreate && (
              <Link to="/gp/n8/properties/new" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-ad-text px-4 text-sm font-semibold text-white hover:bg-slate-800">
                <Plus className="size-4" aria-hidden="true" /> नवीन मालमत्ता
              </Link>
            )}
            {canRegister && (
              <Link to="/gp/n8/assessment-register" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-ad-border bg-white px-3.5 text-sm font-medium text-ad-text hover:bg-slate-50">
                <FileText className="size-4" aria-hidden="true" /> असेसमेंट रजिस्टर
              </Link>
            )}
            <button type="button" onClick={load} disabled={loading} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-ad-border bg-white px-3.5 text-sm font-medium text-ad-text hover:bg-slate-50 disabled:opacity-60">
              <RefreshCw className={cn('size-4', loading && 'animate-spin')} aria-hidden="true" /> Refresh
            </button>
          </div>
        </div>
      </section>

      {error && !d ? (
        <Panel role="alert" className="items-center px-6 py-10 text-center">
          <AlertTriangle className="size-6 text-ad-danger" aria-hidden="true" />
          <p className="mt-2 font-semibold text-ad-text">माहिती मिळाली नाही</p>
          <button type="button" onClick={load} className="mt-3 text-sm font-medium text-ad-primary">पुन्हा प्रयत्न करा</button>
        </Panel>
      ) : (
        <>
          {pendingEntries.length > 0 && (
            <section aria-labelledby="gp-pending" className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-4">
              <h2 id="gp-pending" className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                <Smartphone className="size-4" aria-hidden="true" /> मोबाईल ॲपमधून आलेल्या नोंदी — मंजुरी बाकी
              </h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {pendingEntries.map((e) => (
                  <li key={e.key}>
                    <Link to={`/gp/n8/${e.key}`} className="inline-flex h-9 items-center gap-2 rounded-lg border border-amber-200 bg-white px-3 text-sm font-medium text-ad-text hover:border-amber-400">
                      {e.label}
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900 tabular-nums">{n(e.count)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi icon={Home} tone="blue" label="नोंदवलेल्या मालमत्ता" value={n(t.properties)} sub={`एकूण क्षेत्रफळ ${n(Math.round(t.areaSqft || 0))} चौ.फू.`} loading={loading} />
            <Kpi icon={Building2} tone="purple" label="एकूण भांडवली मूल्य" value={money(t.valuation)} sub="सर्व मजले व खुल्या जागा" loading={loading} />
            <Kpi icon={IndianRupee} tone="green" label="वार्षिक कर आकारणी" value={money(t.totalTax)} sub={t.exemption ? `सूट वजा ${money(t.exemption)}` : 'नमुना ८ नुसार एकूण कर'} loading={loading} />
            <Kpi icon={ListChecks} tone="amber" label="नमुना ८ मास्टर्स" value={`${toMarathiDigits(setupDone)}/${toMarathiDigits(setupTotal)}`} sub={setupDone === setupTotal ? 'सर्व माहिती नोंदवलेली' : 'काही माहिती बाकी आहे'} loading={loading} />
          </div>

          <div className="grid gap-5 lg:gap-6 xl:grid-cols-12">
            <Panel aria-labelledby="gp-tax" className="xl:col-span-5">
              <PanelHeader id="gp-tax" icon={IndianRupee} tone="green" title="कर आकारणी तपशील" subtitle="करनिहाय वार्षिक मागणी" />
              <dl className="flex flex-col px-5 pt-3 pb-5">
                {[
                  ['मालमत्ता कर (इमारत + खुली जागा)', t.propertyTax],
                  ['दिवाबत्ती कर', t.lightTax],
                  ['आरोग्य कर', t.healthTax],
                  ['पाणीपट्टी', t.waterTax],
                ].map(([k, val]) => (
                  <div key={k} className="flex items-center justify-between border-b border-ad-border/70 py-2.5 text-sm">
                    <dt className="text-slate-600">{k}</dt>
                    <dd className="font-medium text-ad-text tabular-nums">{loading ? <Shimmer className="h-4 w-16" /> : money(val)}</dd>
                  </div>
                ))}
                {t.exemption > 0 && (
                  <div className="flex items-center justify-between border-b border-ad-border/70 py-2.5 text-sm">
                    <dt className="text-slate-600">सूट (−)</dt>
                    <dd className="font-medium text-ad-success tabular-nums">−{money(t.exemption)}</dd>
                  </div>
                )}
                <div className="flex items-center justify-between pt-3">
                  <dt className="font-semibold text-ad-text">एकूण</dt>
                  <dd className="text-lg font-bold text-ad-text tabular-nums">{loading ? <Shimmer className="h-5 w-20" /> : money(t.totalTax)}</dd>
                </div>
              </dl>
            </Panel>

            <Panel aria-labelledby="gp-ward" className="xl:col-span-7">
              <PanelHeader id="gp-ward" icon={Layers} tone="blue" title="वॉर्डनिहाय मालमत्ता" subtitle="मालमत्ता संख्या व कर" action={canRegister && <PanelLink to="/gp/n8/properties">सर्व पहा</PanelLink>} />
              <div className="px-5 pt-3 pb-5">
                {loading ? (
                  <Shimmer className="h-32 w-full" />
                ) : !d.byWard.length ? (
                  <EmptyNote>अजून वॉर्ड नोंदवलेले नाहीत</EmptyNote>
                ) : (
                  <ul className="flex flex-col gap-3">
                    {d.byWard.map((w) => (
                      <li key={w.id}>
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-medium text-ad-text">{w.ward}</span>
                          <span className="text-ad-muted tabular-nums">
                            {n(w.properties)} मालमत्ता · <b className="text-ad-text">{money(w.totalTax)}</b>
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                          <div className="h-full rounded-full bg-ad-primary" style={{ width: `${(w.totalTax / maxWardTax) * 100}%` }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Panel>
          </div>

          <div className="grid gap-5 lg:gap-6 xl:grid-cols-12">
            <Panel aria-labelledby="gp-setup" className="xl:col-span-4">
              <PanelHeader id="gp-setup" icon={ListChecks} tone="amber" title="नमुना ८ मास्टर्स" subtitle="मालमत्ता नोंदणीपूर्वी आवश्यक माहिती" />
              <ul className="flex flex-col px-5 pt-3 pb-5">
                {(d?.setup || []).map((s) => {
                  const done = s.count > 0;
                  return (
                    <li key={s.key} className="flex items-center justify-between border-b border-ad-border/70 py-2 text-sm last:border-0">
                      {(() => {
                        const inner = (
                          <>
                            {done ? <CheckCircle2 className="size-4 text-ad-success" aria-hidden="true" /> : <Circle className="size-4 text-slate-300" aria-hidden="true" />}
                            {s.label}
                          </>
                        );
                        return can(SETUP_MODULE[s.key], 'list') ? (
                          <Link to={`/gp/n8/${s.key}`} className="flex items-center gap-2 text-ad-text hover:text-ad-primary">{inner}</Link>
                        ) : (
                          <span className="flex items-center gap-2 text-ad-text">{inner}</span>
                        );
                      })()}
                      <span className={cn('text-xs tabular-nums', done ? 'text-ad-muted' : 'font-medium text-amber-600')}>{done ? `${n(s.count)} नोंदी` : 'बाकी'}</span>
                    </li>
                  );
                })}
                {loading && <Shimmer className="h-40 w-full" />}
              </ul>
            </Panel>

            <Panel aria-labelledby="gp-type" className="xl:col-span-4">
              <PanelHeader id="gp-type" icon={Ruler} tone="purple" title="मिळकत प्रकारानुसार क्षेत्रफळ" subtitle="मजले व खुल्या जागा" />
              <div className="px-5 pt-3 pb-5">
                {loading ? (
                  <Shimmer className="h-32 w-full" />
                ) : !d.byType.length ? (
                  <EmptyNote>मालमत्ता नोंदवल्यावर येथे दिसेल</EmptyNote>
                ) : (
                  <ul className="flex flex-col gap-3">
                    {d.byType.map((x) => (
                      <li key={x.id}>
                        <div className="flex items-start justify-between gap-3 text-sm">
                          <span className="min-w-0 text-ad-text">{x.name}</span>
                          <span className="shrink-0 text-ad-muted tabular-nums">{n(Math.round(x.areaSqft))} चौ.फू.</span>
                        </div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                          <div className="h-full rounded-full bg-ad-purple" style={{ width: `${(x.areaSqft / totalArea) * 100}%` }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Panel>

            <Panel aria-labelledby="gp-recent" className="xl:col-span-4">
              <PanelHeader id="gp-recent" icon={Home} tone="slate" title="अलीकडील नोंदी" subtitle="नवीन / बदललेल्या मालमत्ता" action={canRegister && <PanelLink to="/gp/n8/properties">यादी</PanelLink>} />
              <ul className="flex flex-col px-5 pt-3 pb-5">
                {loading ? (
                  <Shimmer className="h-32 w-full" />
                ) : !d.recent.length ? (
                  <EmptyNote>अजून नोंदी नाहीत</EmptyNote>
                ) : (
                  d.recent.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-3 border-b border-ad-border/70 py-2.5 last:border-0">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ad-text">
                          {toMarathiDigits(r.propertyNo)} · {r.owner}
                        </p>
                        <p className="text-xs text-ad-muted">
                          वॉर्ड {toMarathiDigits(r.ward)} · {r.isNew ? 'नोंदवली' : 'बदलली'} {relTime(r.updatedAt)}
                        </p>
                      </div>
                      <span className="shrink-0 text-sm font-semibold text-ad-text tabular-nums">{money(r.totalTax)}</span>
                    </li>
                  ))
                )}
              </ul>
            </Panel>
          </div>

          {canRegister && (
            <Link to="/gp/n8/properties" className="group flex items-center justify-between rounded-xl border border-ad-border bg-white px-5 py-4 text-sm hover:border-blue-200">
              <span className="text-ad-text">
                <b>नमुना क्रमांक ८</b> — मालमत्ता नोंदणी व कर आकारणी उघडा
              </span>
              <ArrowRight className="size-4 text-ad-primary transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
          )}
        </>
      )}
    </div>
  );
}

export default function GpDashboardPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
