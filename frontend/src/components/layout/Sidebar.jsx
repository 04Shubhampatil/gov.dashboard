import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, X } from 'lucide-react';
import useMenu from '../../config/useMenu';
import { useAuth } from '../../context/AuthContext';
import Logo from './Logo';
import cn from '../ui/cn';

export const SIDEBAR_WIDTH = 260;
export const RAIL_WIDTH = 72;

const isActivePath = (path, to) => path === to || path.startsWith(`${to}/`);

/**
 * Tooltip for the collapsed rail. Rendered with `position: fixed` next to the hovered icon,
 * so the scrolling nav (overflow) cannot clip it.
 */
function RailTooltip({ tip }) {
  if (!tip) return null;
  return (
    <div
      role="tooltip"
      className="pointer-events-none fixed z-[60] -translate-y-1/2 rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-white shadow-lg ring-1 ring-white/10"
      style={{ top: tip.top, left: RAIL_WIDTH + 10 }}
    >
      {tip.label}
    </div>
  );
}

function NavItem({ item, rail, onNavigate, onTip }) {
  const Icon = item.icon;
  const show = (e) => {
    if (!rail) return;
    const r = e.currentTarget.getBoundingClientRect();
    onTip({ label: item.label, top: r.top + r.height / 2 });
  };
  return (
    <NavLink
      to={item.to}
      onClick={onNavigate}
      aria-label={rail ? item.label : undefined}
      onMouseEnter={show}
      onFocus={show}
      onMouseLeave={() => rail && onTip(null)}
      onBlur={() => rail && onTip(null)}
      className={({ isActive }) =>
        cn(
          'group/link relative flex rounded-lg text-[13.5px] leading-[1.35] transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-blue-400/60 focus-visible:outline-none',
          rail ? 'mx-auto size-10 items-center justify-center' : 'items-start gap-3 py-[7px] pr-2.5 pl-3',
          isActive ? 'bg-white/[0.08] font-medium text-white' : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && <span className={cn('absolute rounded-full bg-ad-primary', rail ? 'inset-x-2.5 -bottom-0.5 h-0.5' : 'inset-y-2 -left-px w-[3px]')} aria-hidden="true" />}
          {Icon && (
            <Icon
              className={cn('size-[18px] shrink-0', !rail && 'mt-px', isActive ? 'text-blue-400' : 'text-slate-500 group-hover/link:text-slate-300')}
              strokeWidth={1.8}
              aria-hidden="true"
            />
          )}
          {/* long Marathi labels wrap onto a second line instead of being cut off */}
          {!rail && <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{item.label}</span>}
          {!rail && item.soon && (
            <span className="mt-px shrink-0 rounded bg-white/[0.06] px-1.5 py-px text-[10px] font-medium text-slate-500" title="हे पान अजून तयार होत आहे">
              लवकरच
            </span>
          )}
        </>
      )}
    </NavLink>
  );
}

function Section({ section, rail, path, onNavigate, onTip }) {
  const containsActive = section.items.some((c) => c.to && isActivePath(path, c.to));
  const [open, setOpen] = useState(section.defaultOpen ?? true);
  useEffect(() => {
    if (containsActive) setOpen(true);
  }, [containsActive]);
  const Icon = section.icon;

  if (rail) {
    return (
      <div className="flex flex-col gap-1 border-t border-white/[0.06] pt-3 first:border-0 first:pt-0">
        {section.items.filter((it) => it.to).map((it) => (
          <NavItem key={it.to} item={it} rail onNavigate={onNavigate} onTip={onTip} />
        ))}
      </div>
    );
  }
  if (section.bare) {
    return (
      <div className="flex flex-col gap-0.5">
        {section.items.map((it) => (
          <NavItem key={it.to} item={it} onNavigate={onNavigate} onTip={onTip} />
        ))}
      </div>
    );
  }

  const id = `nav-${section.section}`;
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={id}
        className="group/sec flex w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-left transition-colors hover:bg-white/[0.03] focus-visible:ring-2 focus-visible:ring-blue-400/60 focus-visible:outline-none"
      >
        {Icon && <Icon className="size-4 shrink-0 text-slate-500 group-hover/sec:text-slate-300" aria-hidden="true" />}
        <span className="flex-1 truncate text-[12.5px] font-semibold text-slate-400 group-hover/sec:text-slate-200">{section.section}</span>
        <span className="rounded px-1.5 text-[10.5px] font-medium text-slate-500 tabular-nums">{section.items.filter((it) => it.to).length}</span>
        <ChevronDown className={cn('size-3.5 shrink-0 text-slate-500 transition-transform duration-200', !open && '-rotate-90')} aria-hidden="true" />
      </button>
      {/* grid-rows trick: animates height between 0 and auto */}
      <div id={id} className={cn('grid transition-[grid-template-rows] duration-200 ease-out', open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}>
        <div className="min-h-0 overflow-hidden" inert={open ? undefined : ''}>
          <div className="mt-1 ml-[18px] flex flex-col gap-0.5 border-l border-white/[0.07] pl-2">
            {section.items.map((it, i) =>
              it.to ? (
                <NavItem key={it.to + i} item={it} onNavigate={onNavigate} onTip={onTip} />
              ) : (
                <p key={`h-${it.heading}-${i}`} className="mt-2 px-3 pb-0.5 text-[11px] font-semibold tracking-wide text-slate-500 first:mt-0.5">
                  {it.heading}
                </p>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function SidebarContent({ rail, onClose, mobile }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const { sections: menu } = useMenu();
  const [tip, setTip] = useState(null);
  const onTip = useCallback((t) => setTip(t), []);
  useEffect(() => setTip(null), [pathname, rail]);

  return (
    <div className="flex h-full flex-col bg-ad-sidebar text-white">
      <div className={cn('flex shrink-0 items-center', rail ? 'h-16 justify-center px-2' : 'h-[72px] justify-between pr-3 pl-5')}>
        <Link
          to="/dashboard"
          onClick={onClose}
          aria-label="आपले सरकार — Dashboard"
          className="rounded-md focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-4 focus-visible:ring-offset-ad-sidebar focus-visible:outline-none"
        >
          <Logo dark compact={rail} className={rail ? undefined : '[&_img]:h-10'} />
        </Link>
        {mobile && (
          <button type="button" onClick={onClose} aria-label="मेनू बंद करा (Close menu)" className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white">
            <X className="size-5" aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="mx-4 h-px shrink-0 bg-white/[0.06]" aria-hidden="true" />

      {/* scrolls independently of the page */}
      <nav
        aria-label="Main"
        onScroll={() => tip && setTip(null)}
        className={cn('scrollbar-dark flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain py-5', rail ? 'px-2' : 'px-3')}
      >
        {menu.map((s, i) => (
          <div key={s.section} className="flex flex-col gap-1.5">
            {/* group label (e.g. "दैनंदिन कामकाज") above the first section of each group */}
            {!rail && s.group && s.group !== menu[i - 1]?.group && (
              <p className="px-3 text-[10.5px] font-semibold tracking-[0.08em] text-blue-300/70 uppercase">{s.group}</p>
            )}
            <Section section={s} rail={rail} path={pathname} onNavigate={onClose} onTip={onTip} />
          </div>
        ))}
      </nav>

      {!rail && user && (
        <div className="shrink-0 border-t border-white/[0.06] px-5 py-3.5">
          <p className="truncate text-[13px] font-medium text-slate-200">{user.fullName || user.username}</p>
          <p className="truncate text-xs text-slate-500">{user.role?.nameMr || user.role?.name}</p>
        </div>
      )}
      {rail && <RailTooltip tip={tip} />}
    </div>
  );
}

/** Desktop: fixed sidebar that collapses to an icon rail (top-bar menu button). Mobile: off-canvas drawer. */
export default function Sidebar({ rail, mobileOpen, onCloseMobile }) {
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKey = (e) => e.key === 'Escape' && onCloseMobile();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileOpen, onCloseMobile]);

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-30 hidden transition-[width] duration-200 ease-out lg:block" style={{ width: rail ? RAIL_WIDTH : SIDEBAR_WIDTH }}>
        <SidebarContent rail={rail} />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 animate-fade-in bg-slate-900/50" onClick={onCloseMobile} aria-hidden="true" />
          <aside className="relative h-full max-w-[85vw] shadow-pop" style={{ width: 280 }}>
            <SidebarContent mobile onClose={onCloseMobile} />
          </aside>
        </div>
      )}
    </>
  );
}
