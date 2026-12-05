import { useQuery } from '@tanstack/react-query'
import { NavLink, Outlet, useOutletContext, useParams } from 'react-router-dom'
import { api } from '../../shared/lib/api'
import { formatCurrency, formatDate } from '../../shared/lib/formatters'
import { PageHeader } from '../../shared/ui/form-controls'
import { StatusBadge } from '../../shared/ui/StatusBadge'

export interface Project {
  id: string
  project_code: string
  subject: string
  location: string | null
  network_no: string | null
  po_number: string | null
  status: string
  contract_amount: string
  currency: string
  started_at: string | null
  completion_date: string | null
}

const TABS = [
  { to: '', label: 'Overview', end: true },
  { to: 'quotation', label: 'Quotation' },
  { to: 'bom', label: 'BOM' },
  { to: 'coc', label: 'COC' },
  { to: 'warranty', label: 'Warranty & Acceptance' },
  { to: 'billing', label: 'Billing' },
]

/**
 * /projects/:projectId — the tabbed workspace from the spec.
 * Children (tab panels) render through <Outlet/> below the header.
 */
export function ProjectWorkspacePage() {
  const { projectId } = useParams<{ projectId: string }>()

  const { data: project, isLoading, error } = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => api.get<Project>(`/projects/${projectId}`),
    enabled: Boolean(projectId),
  })

  if (isLoading) {
    return <div className="text-sm text-steel">Loading project…</div>
  }
  if (error || !project) {
    return (
      <div className="rounded border border-line bg-white p-6 text-sm text-brand">
        Project not found or you don’t have access.
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title={`${project.project_code} — ${project.subject}`}
        subtitle={[project.location, project.po_number ? `PO ${project.po_number}` : null]
          .filter(Boolean)
          .join(' · ')}
        actions={<StatusBadge status={project.status} />}
      />

      <div className="mb-4 flex flex-wrap gap-1 border-b border-line">
        {TABS.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) =>
              `-mb-px border-b-2 px-3 py-2 text-sm font-medium transition ${
                isActive
                  ? 'border-brand text-brand'
                  : 'border-transparent text-steel hover:text-ink'
              }`
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </div>

      <Outlet context={{ project }} />
    </div>
  )
}

/** Overview tab — shared via useOutletContext by child routes. */
export function ProjectOverview() {
  const { project } = useOutletContext<{ project: Project }>()
  const facts: Array<[string, string]> = [
    ['Status', project.status.replace('_', ' ')],
    ['Contract amount', formatCurrency(project.contract_amount)],
    ['Location', project.location ?? '—'],
    ['Network no.', project.network_no ?? '—'],
    ['PO number', project.po_number ?? '—'],
    ['Started', formatDate(project.started_at)],
    ['Completion date', formatDate(project.completion_date)],
  ]

  return (
    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {facts.map(([label, value]) => (
        <div key={label} className="rounded border border-line bg-white p-3">
          <dt className="text-xs font-semibold uppercase tracking-wide text-steel">{label}</dt>
          <dd className="mt-1 text-sm font-medium capitalize text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Placeholder tab panel for modules landing in Phase 2. */
export function TabPlaceholder({ title, note }: { title: string; note: string }) {
  return (
    <div className="rounded border border-dashed border-line bg-white p-8 text-center">
      <h2 className="text-sm font-semibold text-ink">{title}</h2>
      <p className="mt-1 text-sm text-steel">{note}</p>
    </div>
  )
}
