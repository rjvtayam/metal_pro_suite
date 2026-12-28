import { createBrowserRouter, Navigate } from 'react-router-dom'
import { RouteErrorFallback } from './AppErrorBoundary'
import { AppShell } from './AppShell'
import { RequireAuth } from './RequireAuth'
import { LandingPage } from '../features/landing/LandingPage'
import { LoginPage } from '../features/auth/LoginPage'
import {
  AuditLogsRoute,
  BillingTabRoute,
  BinRoute,
  BomTabRoute,
  ClientsRoute,
  CocCreateRoute,
  CocEditRoute,
  CocListRoute,
  CocTabRoute,
  CocViewRoute,
  CompanyProfileRoute,
  DashboardRoute,
  LedgerRoute,
  ProjectOverviewRoute,
  ProjectsRoute,
  ProjectWorkspaceRoute,
  QuotationTabRoute,
  SettingsRoute,
  UsersRoute,
  WacTabRoute,
} from './routeElements'

export const router = createBrowserRouter([
  /* ---- public ---- */
  { path: '/', element: <LandingPage />, errorElement: <RouteErrorFallback /> },
  {
    path: '/company-profile',
    element: <CompanyProfileRoute />,
    errorElement: <RouteErrorFallback />,
  },
  { path: '/login', element: <LoginPage />, errorElement: <RouteErrorFallback /> },

  /* ---- protected (pathless layout: RequireAuth + AppShell) ---- */
  {
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    // one errorElement covers every child route (audit F7)
    errorElement: <RouteErrorFallback />,
    children: [
      { path: '/dashboard', element: <DashboardRoute /> },
      { path: '/clients', element: <ClientsRoute /> },
      { path: '/billing/ledger', element: <LedgerRoute /> },
      { path: '/users', element: <UsersRoute /> },
      { path: '/audit', element: <AuditLogsRoute /> },
      { path: '/bin', element: <BinRoute /> },
      { path: '/settings', element: <SettingsRoute /> },
      {
        path: '/certificates/coc',
        children: [
          { index: true, element: <CocListRoute /> },
          { path: 'new', element: <CocCreateRoute /> },
          { path: ':id', element: <CocViewRoute /> },
          { path: ':id/edit', element: <CocEditRoute /> },
        ],
      },
      {
        path: '/projects',
        children: [
          { index: true, element: <ProjectsRoute /> },
          {
            path: ':projectId',
            element: <ProjectWorkspaceRoute />,
            children: [
              { index: true, element: <ProjectOverviewRoute /> },
              { path: 'quotation', element: <QuotationTabRoute /> },
              { path: 'bom', element: <BomTabRoute /> },
              { path: 'coc', element: <CocTabRoute /> },
              { path: 'warranty', element: <WacTabRoute /> },
              { path: 'billing', element: <BillingTabRoute /> },
            ],
          },
        ],
      },
    ],
  },

  /* ---- unknown → back to the landing page ---- */
  { path: '*', element: <Navigate to="/" replace /> },
])
