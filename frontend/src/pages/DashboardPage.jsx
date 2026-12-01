import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import useDashboardData from '../components/dashboard/useDashboardData';
import WelcomeBanner from '../components/dashboard/WelcomeBanner';
import KpiCards from '../components/dashboard/KpiCards';
import RegistrationsChart from '../components/dashboard/RegistrationsChart';
import PerformancePanel from '../components/dashboard/PerformancePanel';
import RegistrationReport from '../components/dashboard/RegistrationReport';
import RolesChart from '../components/dashboard/RolesChart';
import DistrictTable from '../components/dashboard/DistrictTable';
import WeeklyStats from '../components/dashboard/WeeklyStats';
import SigninsChart from '../components/dashboard/SigninsChart';
import ActivityTimeline from '../components/dashboard/ActivityTimeline';
import GeoCoverage from '../components/dashboard/GeoCoverage';
import { Panel } from '../components/dashboard/primitives';

/** Shown when the summary could not be loaded at all. */
function LoadError({ onRetry, retrying }) {
  return (
    <Panel role="alert" className="items-center px-6 py-10 text-center">
      <span className="flex size-11 items-center justify-center rounded-full bg-rose-50 text-ad-danger">
        <AlertTriangle className="size-5" aria-hidden="true" />
      </span>
      <h2 className="mt-3 text-base font-semibold text-ad-text">डॅशबोर्ड माहिती मिळाली नाही</h2>
      <p className="mt-1 max-w-sm text-sm text-ad-muted">सर्व्हरशी संपर्क होऊ शकला नाही. थोड्या वेळाने पुन्हा प्रयत्न करा.</p>
      <button
        type="button"
        onClick={onRetry}
        disabled={retrying}
        className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg bg-ad-primary px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
      >
        <RefreshCw className={retrying ? 'size-4 animate-spin' : 'size-4'} aria-hidden="true" /> पुन्हा प्रयत्न करा
      </button>
    </Panel>
  );
}

/**
 * Super Admin dashboard. Every figure comes from GET /dashboard/summary (see useDashboardData);
 * sections are separate components in components/dashboard/.
 */
export default function DashboardPage() {
  const { user, can } = useAuth();
  const { data, d, loading, error, refreshing, loadedAt, reload } = useDashboardData();
  const name = user?.fullName?.split(' ')[0] || user?.username || '';
  const props = { d, loading, can };

  return (
    <div className="flex flex-col gap-5 lg:gap-6">
      <WelcomeBanner name={name} d={d} loading={loading} refreshing={refreshing} loadedAt={loadedAt} onRefresh={reload} />

      {error && !data ? (
        <LoadError onRetry={reload} retrying={refreshing} />
      ) : (
        <>
          <KpiCards {...props} />

          <div className="grid gap-5 lg:gap-6 xl:grid-cols-12">
            <RegistrationsChart {...props} className="xl:col-span-8" />
            <PerformancePanel {...props} className="xl:col-span-4" />
          </div>

          <div className="grid gap-5 lg:gap-6 xl:grid-cols-12">
            <RegistrationReport {...props} className="xl:col-span-5" />
            <RolesChart {...props} className="xl:col-span-7" />
          </div>

          <div className="grid gap-5 lg:gap-6 xl:grid-cols-12">
            <DistrictTable {...props} className="xl:col-span-8" />
            <WeeklyStats {...props} className="xl:col-span-4" />
          </div>

          <div className="grid gap-5 lg:gap-6 xl:grid-cols-12">
            <SigninsChart {...props} className="xl:col-span-5" />
            <ActivityTimeline {...props} className="xl:col-span-7" />
          </div>

          <GeoCoverage {...props} />
        </>
      )}
    </div>
  );
}
