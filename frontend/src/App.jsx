import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { Loader2, ShieldAlert } from 'lucide-react';
import { useAuth } from './context/AuthContext';
import AppShell from './components/layout/AppShell';
import { EmptyState } from './components/ui';
import LoginPage from './pages/LoginPage';
import lazyPage from './utils/lazyPage';

// Each page is its own file, downloaded when it is opened; only the login page comes with the first load.
const DashboardPage = lazyPage(() => import('./pages/DashboardPage'));
const PrivilegesPage = lazyPage(() => import('./pages/PrivilegesPage'));
const GrampanchayatPage = lazyPage(() => import('./pages/GrampanchayatPage'));
const UsersPage = lazyPage(() => import('./pages/UsersPage'));
const GpUsersPage = lazyPage(() => import('./pages/GpUsersPage'));
const LightWaterTaxPage = lazyPage(() => import('./pages/LightWaterTaxPage'));
const ConstructionRatePage = lazyPage(() => import('./pages/ConstructionRatePage'));
const DepreciationRatePage = lazyPage(() => import('./pages/DepreciationRatePage'));
const MasterPage = lazyPage(() => import('./pages/MasterPage'));
const ProfilePage = lazyPage(() => import('./pages/ProfilePage'));
const GpDashboardPage = lazyPage(() => import('./pages/egram/GpDashboardPage'));
const GpMasterPage = lazyPage(() => import('./pages/egram/GpMasterPage'));
const PropertiesPage = lazyPage(() => import('./pages/egram/PropertiesPage'));
const PropertyFormPage = lazyPage(() => import('./pages/egram/PropertyFormPage'));
const AssessmentRegisterPage = lazyPage(() => import('./pages/egram/AssessmentRegisterPage'));
const PersonalRegisterPage = lazyPage(() => import('./pages/egram/n8/PersonalRegisterPage'));
const ComingSoonPage = lazyPage(() => import('./pages/egram/ComingSoonPage'));
const DemandPage = lazyPage(() => import('./pages/egram/n9/DemandPage'));
const DemandRegisterPage = lazyPage(() => import('./pages/egram/n9/DemandRegisterPage'));
const ArrearsPage = lazyPage(() => import('./pages/egram/n9/ArrearsPage'));
const ArrearsEntryPage = lazyPage(() => import('./pages/egram/n9/ArrearsEntryPage'));
const BillsPage = lazyPage(() => import('./pages/egram/n9/BillsPage'));
const CollectPage = lazyPage(() => import('./pages/egram/n10/CollectPage'));
const ReceiptsPage = lazyPage(() => import('./pages/egram/n10/ReceiptsPage'));
const N11DemandPage = lazyPage(() => import('./pages/egram/n11/N11DemandPage'));
const N11CollectPage = lazyPage(() => import('./pages/egram/n11/N11CollectPage'));
const N11ReceiptsPage = lazyPage(() => import('./pages/egram/n11/N11ReceiptsPage'));
const N11ReportPage = lazyPage(() => import('./pages/egram/n11/N11ReportPage'));
const N7ReceiptsPage = lazyPage(() => import('./pages/egram/n7/N7ReceiptsPage'));
const N7ReportPage = lazyPage(() => import('./pages/egram/n7/N7ReportPage'));
const N12VouchersPage = lazyPage(() => import('./pages/egram/n12/N12VouchersPage'));
const N12VoucherFormPage = lazyPage(() => import('./pages/egram/n12/N12VoucherFormPage'));
const N12ReportPage = lazyPage(() => import('./pages/egram/n12/N12ReportPage'));
const N1BudgetPage = lazyPage(() => import('./pages/egram/n1/N1BudgetPage'));
const N1ApprovePage = lazyPage(() => import('./pages/egram/n1/N1ApprovePage'));
const N1ReportPage = lazyPage(() => import('./pages/egram/n1/N1ReportPage'));
const N5DaybookPage = lazyPage(() => import('./pages/egram/n5/N5DaybookPage'));
const N5MonthlyPage = lazyPage(() => import('./pages/egram/n5/N5MonthlyPage'));
const N5kReceiptsPage = lazyPage(() => import('./pages/egram/n5/N5kReceiptsPage'));
const N5kTaxPage = lazyPage(() => import('./pages/egram/n5/N5kTaxPage'));
const N5kReconcilePage = lazyPage(() => import('./pages/egram/n5/N5kReconcilePage'));
const N3ReportPage = lazyPage(() => import('./pages/egram/n3/N3ReportPage'));
const N4StatementPage = lazyPage(() => import('./pages/egram/n4/N4StatementPage'));
const N6ClassificationPage = lazyPage(() => import('./pages/egram/n6/N6ClassificationPage'));
const N2SupplementaryPage = lazyPage(() => import('./pages/egram/n2/N2SupplementaryPage'));
const N2ReappropriationPage = lazyPage(() => import('./pages/egram/n2/N2ReappropriationPage'));
const N13RegisterPage = lazyPage(() => import('./pages/egram/n13/N13RegisterPage'));
const N14RegisterPage = lazyPage(() => import('./pages/egram/n14/N14RegisterPage'));
const N18PettyCashPage = lazyPage(() => import('./pages/egram/n18/N18PettyCashPage'));
const N19AttendancePage = lazyPage(() => import('./pages/egram/n19/N19AttendancePage'));
const N19VouchersPage = lazyPage(() => import('./pages/egram/n19/N19VouchersPage'));
const N19MusterPage = lazyPage(() => import('./pages/egram/n19/N19MusterPage'));
const N20BillsPage = lazyPage(() => import('./pages/egram/n20/N20BillsPage'));
const N20AbstractPage = lazyPage(() => import('./pages/egram/n20/N20AbstractPage'));
const N28StatementPage = lazyPage(() => import('./pages/egram/n28/N28StatementPage'));
const ProgressReportPage = lazyPage(() => import('./pages/egram/progress/ProgressReportPage'));
const N29RegisterPage = lazyPage(() => import('./pages/egram/n29/N29RegisterPage'));
const N26StatementPage = lazyPage(() => import('./pages/egram/n26/N26StatementPage'));
const N21SalariesPage = lazyPage(() => import('./pages/egram/n21/N21SalariesPage'));
const N21RegisterPage = lazyPage(() => import('./pages/egram/n21/N21RegisterPage'));
const NoticesPage = lazyPage(() => import('./pages/egram/n9/NoticesPage'));
const TransfersPage = lazyPage(() => import('./pages/egram/n8/TransfersPage'));
const PropertyStatePage = lazyPage(() => import('./pages/egram/n8/PropertyStatePage'));
const RecalcPage = lazyPage(() => import('./pages/egram/n8/RecalcPage'));
const SummaryPage = lazyPage(() => import('./pages/egram/n8/SummaryPage'));
const DiffPage = lazyPage(() => import('./pages/egram/n8/DiffPage'));
const InfoReportPage = lazyPage(() => import('./pages/egram/n8/InfoReportPage'));
const ImportPage = lazyPage(() => import('./pages/egram/ImportPage'));
const SabhaPage = lazyPage(() => import('./pages/egram/sabha/SabhaPage'));
const SabhaDetailPage = lazyPage(() => import('./pages/egram/sabha/SabhaDetailPage'));
const WaterLedgerPage = lazyPage(() => import('./pages/egram/water/WaterLedgerPage'));
const CivilRegistersPage = lazyPage(() => import('./pages/egram/mobile/CivilRegistersPage'));
const GrievancesPage = lazyPage(() => import('./pages/egram/mobile/GrievancesPage'));
const CertificatesPage = lazyPage(() => import('./pages/egram/mobile/CertificatesPage'));
const AppContentPage = lazyPage(() => import('./pages/egram/mobile/AppContentPage'));
const AppUsersPage = lazyPage(() => import('./pages/egram/mobile/AppUsersPage'));
const ErrorLogPage = lazyPage(() => import('./pages/ErrorLogPage'));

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
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/error-log" element={<Guard module="error-logs"><ErrorLogPage /></Guard>} />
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
        <Route path="/gp/progress/:slug" element={<Guard module="legacy-44"><ProgressReportPage /></Guard>} />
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
