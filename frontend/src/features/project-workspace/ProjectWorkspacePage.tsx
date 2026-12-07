import { NavLink, Outlet, useOutletContext, useParams } from 'react-router-dom'
import { useGetProjectApiV1ProjectsProjectIdGet } from '../../shared/api/generated/endpoints'
import type { ProjectOut } from '../../shared/api/generated/model'
import { formatCurrency, formatDate } from '../../shared/lib/formatters'
import { PageHeader } from '../../shared/ui/form-controls'
import { StatusBadge } from '../../shared/ui/StatusBadge'

export type Project = ProjectOut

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

  const { data: res, isLoading, error } = useGetProjectApiV1ProjectsProjectIdGet(projectId ?? '', {
    query: {
      queryKey: ['project', projectId],
      enabled: Boolean(projectId),
    },
  })
  const project = res?.status === 200 ? res.data : undefined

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
