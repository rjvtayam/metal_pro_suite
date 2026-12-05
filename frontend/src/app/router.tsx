import { createBrowserRouter, Navigate } from 'react-router-dom'
import { AppShell } from './AppShell'
import { RequireAuth } from './RequireAuth'
import { ClientsPage } from '../features/clients/ClientsPage'
import { CocFormPage } from '../features/coc/CocFormPage'
import { CocListPage } from '../features/coc/CocListPage'
import { CocViewPage } from '../features/coc/CocViewPage'
import { DashboardPage } from '../features/dashboard/DashboardPage'
import { LandingPage } from '../features/landing/LandingPage'
import { LoginPage } from '../features/auth/LoginPage'
import {
  ProjectOverview,
  ProjectWorkspacePage,
} from '../features/project-workspace/ProjectWorkspacePage'
import { QuotationTab } from '../features/project-workspace/tabs/QuotationTab'
import { BillingTab } from '../features/project-workspace/tabs/BillingTab'
import { CocTab } from '../features/project-workspace/tabs/CocTab'
import { WacTab } from '../features/project-workspace/tabs/WacTab'
import { BomTab } from '../features/project-workspace/tabs/BomTab'
import { ProjectsPage } from '../features/projects/ProjectsPage'

export const router = createBrowserRouter([
  /* ---- public ---- */
  { path: '/', element: <LandingPage /> },
  { path: '/login', element: <LoginPage /> },

  /* ---- protected (pathless layout: RequireAuth + AppShell) ---- */
  {
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    children: [
      { path: '/dashboard', element: <DashboardPage /> },
      { path: '/clients', element: <ClientsPage /> },
      {
        path: '/certificates/coc',
        children: [
          { index: true, element: <CocListPage /> },
          { path: 'new', element: <CocFormPage mode="create" /> },
          { path: ':id', element: <CocViewPage /> },
          { path: ':id/edit', element: <CocFormPage mode="edit" /> },
        ],
      },
      {
        path: '/projects',
        children: [
          { index: true, element: <ProjectsPage /> },
          {
            path: ':projectId',
            element: <ProjectWorkspacePage />,
            children: [
              { index: true, element: <ProjectOverview /> },
              { path: 'quotation', element: <QuotationTab /> },
              { path: 'bom', element: <BomTab /> },
              { path: 'coc', element: <CocTab /> },
              { path: 'warranty', element: <WacTab /> },
              { path: 'billing', element: <BillingTab /> },
            ],
          },
        ],
      },
    ],
  },

  /* ---- unknown → back to the landing page ---- */
  { path: '*', element: <Navigate to="/" replace /> },
])
