import { lazy, Suspense, type ReactNode } from 'react'

const LandingPage = lazy(() =>
  import('../features/landing/LandingPage').then((m) => ({ default: m.LandingPage })),
)
const CompanyProfilePage = lazy(() =>
  import('../features/company/CompanyProfilePage').then((m) => ({
    default: m.CompanyProfilePage,
  })),
)
const LoginPage = lazy(() =>
  import('../features/auth/LoginPage').then((m) => ({ default: m.LoginPage })),
)
const DashboardPage = lazy(() =>
  import('../features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })),
)
const ClientsPage = lazy(() =>
  import('../features/clients/ClientsPage').then((m) => ({ default: m.ClientsPage })),
)
const ProjectsPage = lazy(() =>
  import('../features/projects/ProjectsPage').then((m) => ({ default: m.ProjectsPage })),
)
const ProjectWorkspacePage = lazy(() =>
  import('../features/project-workspace/ProjectWorkspacePage').then((m) => ({
    default: m.ProjectWorkspacePage,
  })),
)
const ProjectOverview = lazy(() =>
  import('../features/project-workspace/ProjectWorkspacePage').then((m) => ({
    default: m.ProjectOverview,
  })),
)
const QuotationTab = lazy(() =>
  import('../features/project-workspace/tabs/QuotationTab').then((m) => ({
    default: m.QuotationTab,
  })),
)
const BomTab = lazy(() =>
  import('../features/project-workspace/tabs/BomTab').then((m) => ({ default: m.BomTab })),
)
const CocTab = lazy(() =>
  import('../features/project-workspace/tabs/CocTab').then((m) => ({ default: m.CocTab })),
)
const WacTab = lazy(() =>
  import('../features/project-workspace/tabs/WacTab').then((m) => ({ default: m.WacTab })),
)
const BillingTab = lazy(() =>
  import('../features/project-workspace/tabs/BillingTab').then((m) => ({
    default: m.BillingTab,
  })),
)
const CocListPage = lazy(() =>
  import('../features/coc/CocListPage').then((m) => ({ default: m.CocListPage })),
)
const CocFormPage = lazy(() =>
  import('../features/coc/CocFormPage').then((m) => ({ default: m.CocFormPage })),
)
const CocViewPage = lazy(() =>
  import('../features/coc/CocViewPage').then((m) => ({ default: m.CocViewPage })),
)
const LedgerPage = lazy(() =>
  import('../features/billing/LedgerPage').then((m) => ({ default: m.LedgerPage })),
)
const UsersPage = lazy(() =>
  import('../features/users/UsersPage').then((m) => ({ default: m.UsersPage })),
)
const AuditLogsPage = lazy(() =>
  import('../features/audit/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage })),
)
const BinPage = lazy(() =>
  import('../features/bin/BinPage').then((m) => ({ default: m.BinPage })),
)
const SettingsPage = lazy(() =>
  import('../features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
)

function PageFallback() {
  return (
    <div className="space-y-3 p-2">
      <div className="skeleton h-10 w-64 rounded-lg" />
      <div className="skeleton h-48 w-full rounded-2xl" />
    </div>
  )
}

function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PageFallback />}>{children}</Suspense>
}

function PublicFallback() {
  return <div className="min-h-screen bg-[#0c0e13]" aria-hidden="true" />
}

export function LandingRoute() {
  return (
    <Suspense fallback={<PublicFallback />}>
      <LandingPage />
    </Suspense>
  )
}
export function CompanyProfileRoute() {
  return (
    <Suspense fallback={<PublicFallback />}>
      <CompanyProfilePage />
    </Suspense>
  )
}
export function LoginRoute() {
  return (
    <Suspense fallback={<PublicFallback />}>
      <LoginPage />
    </Suspense>
  )
}
export function DashboardRoute() {
  return <Lazy><DashboardPage /></Lazy>
}
export function ClientsRoute() {
  return <Lazy><ClientsPage /></Lazy>
}
export function ProjectsRoute() {
  return <Lazy><ProjectsPage /></Lazy>
}
export function ProjectWorkspaceRoute() {
  return <Lazy><ProjectWorkspacePage /></Lazy>
}
export function ProjectOverviewRoute() {
  return <Lazy><ProjectOverview /></Lazy>
}
export function QuotationTabRoute() {
  return <Lazy><QuotationTab /></Lazy>
}
export function BomTabRoute() {
  return <Lazy><BomTab /></Lazy>
}
export function CocTabRoute() {
  return <Lazy><CocTab /></Lazy>
}
export function WacTabRoute() {
  return <Lazy><WacTab /></Lazy>
}
export function BillingTabRoute() {
  return <Lazy><BillingTab /></Lazy>
}
export function CocListRoute() {
  return <Lazy><CocListPage /></Lazy>
}
export function CocCreateRoute() {
  return <Lazy><CocFormPage mode="create" /></Lazy>
}
export function CocViewRoute() {
  return <Lazy><CocViewPage /></Lazy>
}
export function CocEditRoute() {
  return <Lazy><CocFormPage mode="edit" /></Lazy>
}
export function LedgerRoute() {
  return <Lazy><LedgerPage /></Lazy>
}
export function UsersRoute() {
  return <Lazy><UsersPage /></Lazy>
}
export function AuditLogsRoute() {
  return <Lazy><AuditLogsPage /></Lazy>
}
export function BinRoute() {
  return <Lazy><BinPage /></Lazy>
}
export function SettingsRoute() {
  return <Lazy><SettingsPage /></Lazy>
}
