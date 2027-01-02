import { Suspense, useCallback, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar, { RAIL_WIDTH, SIDEBAR_WIDTH } from './Sidebar';
import Topbar from './Topbar';
import PasswordBanner from './PasswordBanner';
import ErrorBoundary from '../ErrorBoundary';

const RAIL_KEY = 'gd_sidebar_rail';

export default function AppShell() {
  const [rail, setRail] = useState(() => {
    try {
      return localStorage.getItem(RAIL_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const { pathname } = useLocation();

  useEffect(() => setMobileOpen(false), [pathname]);

  const toggleRail = () =>
    setRail((r) => {
      try {
        localStorage.setItem(RAIL_KEY, r ? '0' : '1');
      } catch {
        /* storage unavailable */
      }
      return !r;
    });
  const closeMobile = useCallback(() => setMobileOpen(false), []);

  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only z-50 rounded-lg bg-brand-600 px-3 py-2 text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        Skip to content
      </a>
      <Sidebar rail={rail} mobileOpen={mobileOpen} onCloseMobile={closeMobile} />
      <div className="flex min-h-screen flex-col transition-[padding] duration-200 ease-out lg:pl-[var(--sidebar-w)]" style={{ '--sidebar-w': `${rail ? RAIL_WIDTH : SIDEBAR_WIDTH}px` }}>
        <Topbar onOpenMobile={() => setMobileOpen(true)} onToggleRail={toggleRail} />
        <main id="main" className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
          <PasswordBanner />
          {/* pages are downloaded when opened; one broken page leaves the menu working */}
          <ErrorBoundary resetKey={pathname}>
            <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-white dark:bg-slate-900" aria-busy="true" aria-label="लोड होत आहे" />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
