import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { Loader2, ShieldAlert } from 'lucide-react';
import { useAuth } from './context/AuthContext';
import AppShell from './components/layout/AppShell';
import { EmptyState } from './components/ui';
import LoginPage from './pages/LoginPage';
import { lazy, Suspense } from 'react';
// Charts (Recharts) are only needed here, so the dashboard loads as its own chunk.
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
import PrivilegesPage from './pages/PrivilegesPage';
import GrampanchayatPage from './pages/GrampanchayatPage';
import UsersPage from './pages/UsersPage';
import GpUsersPage from './pages/GpUsersPage';
import LightWaterTaxPage from './pages/LightWaterTaxPage';
import ConstructionRatePage from './pages/ConstructionRatePage';
import DepreciationRatePage from './pages/DepreciationRatePage';
import MasterPage from './pages/MasterPage';
import ProfilePage from './pages/ProfilePage';
import GpDashboardPage from './pages/egram/GpDashboardPage';
import GpMasterPage from './pages/egram/GpMasterPage';
import PropertiesPage from './pages/egram/PropertiesPage';
import PropertyFormPage from './pages/egram/PropertyFormPage';
import AssessmentRegisterPage from './pages/egram/AssessmentRegisterPage';
import PersonalRegisterPage from './pages/egram/n8/PersonalRegisterPage';
import ComingSoonPage from './pages/egram/ComingSoonPage';
import DemandPage from './pages/egram/n9/DemandPage';
import DemandRegisterPage from './pages/egram/n9/DemandRegisterPage';
import ArrearsPage from './pages/egram/n9/ArrearsPage';
import ArrearsEntryPage from './pages/egram/n9/ArrearsEntryPage';
import BillsPage from './pages/egram/n9/BillsPage';
import CollectPage from './pages/egram/n10/CollectPage';
import ReceiptsPage from './pages/egram/n10/ReceiptsPage';
import N11DemandPage from './pages/egram/n11/N11DemandPage';
import N11CollectPage from './pages/egram/n11/N11CollectPage';
import N11ReceiptsPage from './pages/egram/n11/N11ReceiptsPage';
import N11ReportPage from './pages/egram/n11/N11ReportPage';
import N7ReceiptsPage from './pages/egram/n7/N7ReceiptsPage';
import N7ReportPage from './pages/egram/n7/N7ReportPage';
import N12VouchersPage from './pages/egram/n12/N12VouchersPage';
import N12VoucherFormPage from './pages/egram/n12/N12VoucherFormPage';
import N12ReportPage from './pages/egram/n12/N12ReportPage';
import N1BudgetPage from './pages/egram/n1/N1BudgetPage';
import N1ApprovePage from './pages/egram/n1/N1ApprovePage';
import N1ReportPage from './pages/egram/n1/N1ReportPage';
import N5DaybookPage from './pages/egram/n5/N5DaybookPage';
import N5MonthlyPage from './pages/egram/n5/N5MonthlyPage';
import N5kReceiptsPage from './pages/egram/n5/N5kReceiptsPage';
import N5kTaxPage from './pages/egram/n5/N5kTaxPage';
import N5kReconcilePage from './pages/egram/n5/N5kReconcilePage';
import N3ReportPage from './pages/egram/n3/N3ReportPage';
import N4StatementPage from './pages/egram/n4/N4StatementPage';
import N6ClassificationPage from './pages/egram/n6/N6ClassificationPage';
import N2SupplementaryPage from './pages/egram/n2/N2SupplementaryPage';
import N2ReappropriationPage from './pages/egram/n2/N2ReappropriationPage';
import N13RegisterPage from './pages/egram/n13/N13RegisterPage';
import N14RegisterPage from './pages/egram/n14/N14RegisterPage';
import N18PettyCashPage from './pages/egram/n18/N18PettyCashPage';
import N19AttendancePage from './pages/egram/n19/N19AttendancePage';
import N19VouchersPage from './pages/egram/n19/N19VouchersPage';
import N19MusterPage from './pages/egram/n19/N19MusterPage';
import N20BillsPage from './pages/egram/n20/N20BillsPage';
import N20AbstractPage from './pages/egram/n20/N20AbstractPage';
import N28StatementPage from './pages/egram/n28/N28StatementPage';
import N29RegisterPage from './pages/egram/n29/N29RegisterPage';
import N26StatementPage from './pages/egram/n26/N26StatementPage';
import N21SalariesPage from './pages/egram/n21/N21SalariesPage';
import N21RegisterPage from './pages/egram/n21/N21RegisterPage';
import NoticesPage from './pages/egram/n9/NoticesPage';
import TransfersPage from './pages/egram/n8/TransfersPage';
import PropertyStatePage from './pages/egram/n8/PropertyStatePage';
import RecalcPage from './pages/egram/n8/RecalcPage';
import SummaryPage from './pages/egram/n8/SummaryPage';
import DiffPage from './pages/egram/n8/DiffPage';
import InfoReportPage from './pages/egram/n8/InfoReportPage';
import ImportPage from './pages/egram/ImportPage';
import SabhaPage from './pages/egram/sabha/SabhaPage';
import SabhaDetailPage from './pages/egram/sabha/SabhaDetailPage';
import WaterLedgerPage from './pages/egram/water/WaterLedgerPage';
import CivilRegistersPage from './pages/egram/mobile/CivilRegistersPage';
import GrievancesPage from './pages/egram/mobile/GrievancesPage';
import CertificatesPage from './pages/egram/mobile/CertificatesPage';
import AppContentPage from './pages/egram/mobile/AppContentPage';
import AppUsersPage from './pages/egram/mobile/AppUsersPage';

function RequireAuth({ children }) {
  const { user, loading, loginPath } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate-400" role="status" aria-label="Loading">
        <Loader2 className="size-6 animate-spin" aria-hidden="true" />
      </div>
    );
  }
  // both panels sign in on /login
  if (!user) return <Navigate to={loginPath} replace state={{ from: location.pathname + location.search }} />;
  return children;
}

/** Shows a friendly notice when the role cannot `list` the module. */
function Guard({ module, children }) {
  const { can } = useAuth();
  if (module && !can(module, 'list')) {
    return <EmptyState icon={ShieldAlert} title="परवानगी नाही" description="You do not have permission to view this page. Ask an administrator for access." />;
  }
  return children;
}

function MasterRoute() {
  const { key } = useParams();
  return (
    <Guard module={key}>
      <MasterPage />
    </Guard>
  );
}

/** Unknown URL → home of the panel it belongs to. */
function HomeRedirect() {
  const { portal } = useAuth();
  return <Navigate to={portal === 'gp' ? '/gp/dashboard' : '/dashboard'} replace />;
}

function AdminDashboard() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-white" aria-busy="true" aria-label="लोड होत आहे" />}>
      <DashboardPage />
    </Suspense>
  );
}

export default function App() {
  return (
    <Routes>
      {/* one login page for everyone; the role decides the panel (admin or gram panchayat), each with its own session */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/gp/login" element={<Navigate to="/login" replace />} />
      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route path="/dashboard" element={<AdminDashboard />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/privileges" element={<Guard module="privileges"><PrivilegesPage /></Guard>} />
        <Route path="/masters/grampanchayat" element={<Guard module="grampanchayat"><GrampanchayatPage /></Guard>} />
        <Route path="/masters/grampanchayat/:id/users" element={<Guard module="users"><GpUsersPage /></Guard>} />
        <Route path="/masters/users" element={<Guard module="users"><UsersPage /></Guard>} />
        <Route path="/masters/light-water-tax" element={<Guard module="light-water-tax"><LightWaterTaxPage /></Guard>} />
        <Route path="/masters/construction-rate" element={<Guard module="construction-rate"><ConstructionRatePage /></Guard>} />
        <Route path="/masters/depreciation-rate" element={<Guard module="depreciation-rate"><DepreciationRatePage /></Guard>} />
        <Route path="/masters/:key" element={<MasterRoute />} />

        {/* gram panchayat (e-Gram) panel — only reachable with a gram panchayat session */}
        <Route path="/gp" element={<Navigate to="/gp/dashboard" replace />} />
        <Route path="/gp/dashboard" element={<GpDashboardPage />} />
        <Route path="/gp/profile" element={<ProfilePage />} />
        <Route path="/gp/n8/properties" element={<Guard module="legacy-44"><PropertiesPage /></Guard>} />
        <Route path="/gp/n8/properties/new" element={<Guard module="legacy-44"><PropertyFormPage /></Guard>} />
        <Route path="/gp/n8/properties/:id/edit" element={<Guard module="legacy-44"><PropertyFormPage /></Guard>} />
        <Route path="/gp/n8/assessment-register" element={<Guard module="legacy-30"><AssessmentRegisterPage /></Guard>} />
        <Route path="/gp/n8/personal-register" element={<Guard module="legacy-32"><PersonalRegisterPage /></Guard>} />
        <Route path="/gp/n8/info-report" element={<Guard module="legacy-31"><InfoReportPage /></Guard>} />
        <Route path="/gp/n8/ferfar-report" element={<Guard module="legacy-33"><TransfersPage report /></Guard>} />
        <Route path="/gp/n8/ferfar-requests" element={<Guard module="legacy-46"><TransfersPage /></Guard>} />
        <Route path="/gp/n8/ferfar" element={<Guard module="legacy-47"><TransfersPage decide /></Guard>} />
        <Route path="/gp/n8/summary" element={<Guard module="legacy-35"><SummaryPage /></Guard>} />
        <Route path="/gp/n8/property-no" element={<Guard module="legacy-36"><PropertyStatePage mode="number" /></Guard>} />
        <Route path="/gp/n8/boja" element={<Guard module="legacy-39"><PropertyStatePage mode="boja" /></Guard>} />
        <Route path="/gp/n8/certify" element={<Guard module="legacy-45"><PropertyStatePage mode="certify" /></Guard>} />
        <Route path="/gp/n8/n8-n9-diff" element={<Guard module="legacy-37"><DiffPage /></Guard>} />
        <Route path="/gp/n8/auto-assessment" element={<Guard module="legacy-38"><RecalcPage generate /></Guard>} />
        <Route path="/gp/n8/reassess" element={<Guard module="legacy-40"><RecalcPage /></Guard>} />
        <Route path="/gp/n8/import" element={<Guard module="legacy-44"><ImportPage /></Guard>} />
        <Route path="/gp/n9/notices" element={<Guard module="legacy-61"><NoticesPage kind="notice" /></Guard>} />
        <Route path="/gp/n9/japti" element={<Guard module="legacy-62"><NoticesPage kind="japti" /></Guard>} />
        <Route path="/gp/sabha/meetings" element={<Guard module="mobile-sabha"><SabhaPage /></Guard>} />
        <Route path="/gp/sabha/meetings/:id" element={<Guard module="mobile-sabha"><SabhaDetailPage /></Guard>} />
        <Route path="/gp/water/ledger" element={<Guard module="egram-water-meter"><WaterLedgerPage /></Guard>} />
        <Route path="/gp/registers/birth" element={<Guard module="mobile-registers"><CivilRegistersPage type="birth" /></Guard>} />
        <Route path="/gp/registers/death" element={<Guard module="mobile-registers"><CivilRegistersPage type="death" /></Guard>} />
        <Route path="/gp/registers/marriage" element={<Guard module="mobile-registers"><CivilRegistersPage type="marriage" /></Guard>} />
        <Route path="/gp/n8/:master" element={<GpMasterPage />} />
        {/* नमुना ९ — tax demand */}
        <Route path="/gp/n9/demands" element={<Guard module="legacy-65"><DemandPage /></Guard>} />
        <Route path="/gp/n9/register" element={<Guard module="legacy-58"><DemandRegisterPage /></Guard>} />
        <Route path="/gp/n9/arrears" element={<Guard module="legacy-59"><ArrearsPage /></Guard>} />
        <Route path="/gp/n9/arrears-entry" element={<Guard module="legacy-65"><ArrearsEntryPage /></Guard>} />
        <Route path="/gp/n9/bills" element={<Guard module="legacy-60"><BillsPage /></Guard>} />
        {/* नमुना १० — collection */}
        <Route path="/gp/n10/collect" element={<Guard module="legacy-74"><CollectPage /></Guard>} />
        <Route path="/gp/n10/receipts" element={<Guard module="legacy-68"><ReceiptsPage /></Guard>} />
        {/* नमुना १ — अंदाजपत्रक */}
        <Route path="/gp/n1/budget" element={<Guard module="legacy-7"><N1BudgetPage /></Guard>} />
        <Route path="/gp/n1/approve" element={<Guard module="legacy-8"><N1ApprovePage /></Guard>} />
        <Route path="/gp/n1/report" element={<Guard module="legacy-5"><N1ReportPage /></Guard>} />
        <Route path="/gp/n21/salaries" element={<Guard module="legacy-44"><N21SalariesPage /></Guard>} />
        <Route path="/gp/n21/register" element={<Guard module="legacy-44"><N21RegisterPage /></Guard>} />
        <Route path="/gp/n20/bills" element={<Guard module="legacy-44"><N20BillsPage /></Guard>} />
        <Route path="/gp/n20/abstract" element={<Guard module="legacy-44"><N20AbstractPage /></Guard>} />
        <Route path="/gp/n28/statement" element={<Guard module="legacy-44"><N28StatementPage /></Guard>} />
        <Route path="/gp/n29/register" element={<Guard module="legacy-44"><N29RegisterPage /></Guard>} />
        <Route path="/gp/n26/statement" element={<Guard module="legacy-44"><N26StatementPage /></Guard>} />
        <Route path="/gp/n19/attendance" element={<Guard module="legacy-44"><N19AttendancePage /></Guard>} />
        <Route path="/gp/n19/vouchers" element={<Guard module="legacy-44"><N19VouchersPage /></Guard>} />
        <Route path="/gp/n19/muster" element={<Guard module="legacy-44"><N19MusterPage /></Guard>} />
        <Route path="/gp/n18/petty-cash" element={<Guard module="legacy-44"><N18PettyCashPage /></Guard>} />
        <Route path="/gp/n14/register" element={<Guard module="legacy-44"><N14RegisterPage /></Guard>} />
        <Route path="/gp/n13/register" element={<Guard module="legacy-44"><N13RegisterPage /></Guard>} />
        <Route path="/gp/n2/supplementary" element={<Guard module="legacy-44"><N2SupplementaryPage /></Guard>} />
        <Route path="/gp/n2/reappropriation" element={<Guard module="legacy-44"><N2ReappropriationPage /></Guard>} />
        <Route path="/gp/n6/report" element={<Guard module="legacy-44"><N6ClassificationPage /></Guard>} />
        <Route path="/gp/n4/statement" element={<Guard module="legacy-44"><N4StatementPage /></Guard>} />
        <Route path="/gp/n3/report" element={<Guard module="legacy-44"><N3ReportPage /></Guard>} />
        <Route path="/gp/n5/daybook" element={<Guard module="legacy-44"><N5DaybookPage /></Guard>} />
        <Route path="/gp/n5/by-receipt" element={<Guard module="legacy-44"><N5DaybookPage byReceipt /></Guard>} />
        <Route path="/gp/n5/monthly" element={<Guard module="legacy-44"><N5MonthlyPage /></Guard>} />
        <Route path="/gp/n5k/receipts" element={<Guard module="legacy-44"><N5kReceiptsPage /></Guard>} />
        <Route path="/gp/n5k/tax" element={<Guard module="legacy-44"><N5kTaxPage /></Guard>} />
        <Route path="/gp/n5k/reconcile" element={<Guard module="legacy-44"><N5kReconcilePage /></Guard>} />
        <Route path="/gp/n5k/reconcile-yearly" element={<Guard module="legacy-44"><N5kReconcilePage yearly /></Guard>} />
        {/* नमुना १२ — खर्चाचे प्रमाणक */}
        <Route path="/gp/n12/vouchers" element={<Guard module="legacy-90"><N12VouchersPage /></Guard>} />
        <Route path="/gp/n12/vouchers/new" element={<Guard module="legacy-90"><N12VoucherFormPage /></Guard>} />
        <Route path="/gp/n12/vouchers/:id/edit" element={<Guard module="legacy-90"><N12VoucherFormPage /></Guard>} />
        <Route path="/gp/n12/report" element={<Guard module="legacy-87"><N12ReportPage /></Guard>} />
        {/* नमुना ७ — सामान्य पावती */}
        <Route path="/gp/n7/receipts" element={<Guard module="legacy-13"><N7ReceiptsPage /></Guard>} />
        <Route path="/gp/n7/report" element={<Guard module="legacy-10"><N7ReportPage /></Guard>} />
        {/* नमुना ११ — किरकोळ मागणी */}
        <Route path="/gp/n11/demands" element={<Guard module="legacy-44"><N11DemandPage /></Guard>} />
        <Route path="/gp/n11/collect" element={<Guard module="legacy-44"><N11CollectPage /></Guard>} />
        <Route path="/gp/n11/receipts" element={<Guard module="legacy-44"><N11ReceiptsPage /></Guard>} />
        <Route path="/gp/n11/report" element={<Guard module="legacy-44"><N11ReportPage /></Guard>} />
        {/* नागरिक सेवा (मोबाईल ॲप) */}
        <Route path="/gp/mobile/users" element={<Guard module="mobile-users"><AppUsersPage /></Guard>} />
        <Route path="/gp/mobile/certificates" element={<Guard module="mobile-certificates"><CertificatesPage /></Guard>} />
        <Route path="/gp/mobile/grievances" element={<Guard module="mobile-grievances"><GrievancesPage /></Guard>} />
        <Route path="/gp/mobile/content" element={<Guard module="mobile-content"><AppContentPage /></Guard>} />
        <Route path="/gp/soon/:slug" element={<ComingSoonPage />} />
        <Route path="/" element={<HomeRedirect />} />
      </Route>
      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
}
