import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, ApiError } from '../../shared/lib/api'
import { formatCurrency, formatDate } from '../../shared/lib/formatters'
import { DataTable, type Column } from '../../shared/ui/DataTable'
import { PageBanner } from '../../shared/ui/PageBanner'
import { Chip, PanelHead } from '../../shared/ui/Panel'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { Button, Field, inputClass } from '../../shared/ui/form-controls'

interface Project {
  id: string
  project_code: string
  client_id: string
  subject: string
  location: string | null
  status: string
  contract_amount: string
  currency: string
  completion_date: string | null
  created_at: string
}

interface ClientOption {
  id: string
  client_code: string
  name: string
}

/** Lifecycle order for the filter strip — '' means "all". */
const STATUSES = ['', 'inquiry', 'quoting', 'awarded', 'in_progress', 'completed', 'cancelled']
const ACTIVE_STATUSES = new Set(['awarded', 'in_progress'])

const ICON_BRIEFCASE = (
  <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M4 7h16a1 1 0 0 1 1 1v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a1 1 0 0 1 1-1Z" />
)
const ICON_FOLDER = (
  <path d="M3 8a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8Z" />
)
const ICON_PLUS = (
  <>
    <rect x="3" y="3" width="18" height="18" rx="4" />
    <path d="M12 8v8M8 12h8" />
  </>
)

export function ProjectsPage() {
  const [statusFilter, setStatusFilter] = useState('')
  const [showForm, setShowForm] = useState(false)
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const { data: projects = [], isLoading } = useQuery({
    queryKey: ['projects', 'list'],
    queryFn: () => api.get<Project[]>('/projects?limit=100'),
  })

  const { data: clients = [] } = useQuery({
    queryKey: ['clients', 'options'],
    queryFn: () => api.get<ClientOption[]>('/clients?limit=100'),
  })

  const createMutation = useMutation({
    mutationFn: (payload: { client_id: string; subject: string; location?: string; po_number?: string }) =>
      api.post<Project>('/projects', payload),
    onSuccess: (project) => {
      queryClient.invalidateQueries({ queryKey: ['projects'] })
      navigate(`/projects/${project.id}`)
    },
  })

  /* counts from the full list — filter chips stay accurate while filtering */
  const counts = new Map<string, number>()
  for (const p of projects) counts.set(p.status, (counts.get(p.status) ?? 0) + 1)
  const activeCount = projects.filter((p) => ACTIVE_STATUSES.has(p.status)).length
  const completedCount = counts.get('completed') ?? 0
  const rows = statusFilter ? projects.filter((p) => p.status === statusFilter) : projects

  const columns: Column<Project>[] = [
    {
      key: 'code',
      header: 'Project code',
      render: (p) => (
        <span className="font-mono text-xs font-semibold text-brand">{p.project_code}</span>
      ),
    },
    {
      key: 'subject',
      header: 'Subject',
      render: (p) => <span className="font-medium text-ink">{p.subject}</span>,
    },
    { key: 'location', header: 'Location', render: (p) => p.location ?? '—' },
    { key: 'status', header: 'Status', render: (p) => <StatusBadge status={p.status} /> },
    {
      key: 'amount',
      header: 'Contract',
      className: 'text-right',
      render: (p) => (
        <span className="font-semibold tabular-nums">{formatCurrency(p.contract_amount)}</span>
      ),
    },
    {
      key: 'created',
      header: 'Created',
      render: (p) => <span className="text-steel">{formatDate(p.created_at)}</span>,
    },
  ]

  return (
    <div>
      <PageBanner
        icon={ICON_BRIEFCASE}
        title="Projects"
        subtitle="Full-lifecycle jobs — inquiry → quoting → awarded → in progress → completed. Issued documents snapshot the client and freeze contract totals."
        stats={[
          { label: 'Total', value: isLoading ? '—' : projects.length },
          { label: 'Active', value: isLoading ? '—' : activeCount },
          { label: 'Completed', value: isLoading ? '—' : completedCount },
        ]}
        actions={
          <Button onClick={() => setShowForm((s) => !s)}>
            {showForm ? 'Cancel' : '+ New project'}
          </Button>
        }
      />

      {showForm && (
        <div className="tech-card anim-rise mt-4 rounded-2xl border border-line/60 bg-white p-5 shadow-[0_1px_3px_rgba(15,15,20,0.06)]">
          <PanelHead
            icon={ICON_PLUS}
            title="New project"
            right={<Chip>auto-numbered · PRJ-YYYY-NNNN</Chip>}
          />
          <ProjectForm
            clients={clients}
            submitting={createMutation.isPending}
            error={createMutation.error instanceof ApiError ? createMutation.error.message : null}
            onSubmit={(values) => createMutation.mutate(values)}
            onCancel={() => setShowForm(false)}
          />
        </div>
      )}

      <div className="tech-card anim-fade-up delay-2 mt-4 rounded-2xl border border-line/60 bg-white p-5 shadow-[0_1px_3px_rgba(15,15,20,0.06)]">
        <PanelHead
          icon={ICON_FOLDER}
          title="Project portfolio"
          right={
            <Chip>
              {rows.length} of {projects.length} shown
            </Chip>
          }
        />

        <div className="mt-3.5 flex flex-wrap gap-1.5">
          {STATUSES.map((s) => {
            const count = s ? (counts.get(s) ?? 0) : projects.length
            const on = statusFilter === s
            return (
              <button
                key={s || 'all'}
                onClick={() => setStatusFilter(s)}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.1em] transition-colors ${
                  on
                    ? 'border-brand bg-brand text-white shadow-sm'
                    : count === 0
                      ? 'border-line bg-white text-steel/50 hover:border-brand/40 hover:text-brand'
                      : 'border-line bg-white text-steel hover:border-brand hover:text-brand'
                }`}
              >
                {s ? s.replace('_', ' ') : 'all'}
                <span
                  className={`rounded-full px-1.5 py-px text-[9px] tabular-nums ${
                    on ? 'bg-white/20 text-white' : 'bg-label text-steel/80'
                  }`}
                >
                  {count}
                </span>
              </button>
            )
          })}
        </div>

        <div className="mt-3.5">
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(p) => p.id}
            loading={isLoading}
            onRowClick={(p) => navigate(`/projects/${p.id}`)}
            emptyMessage={
              statusFilter
                ? 'No projects with this status.'
                : 'No projects yet — create the first one.'
            }
          />
        </div>
      </div>
    </div>
  )
}

function ProjectForm({
  clients,
  onSubmit,
  onCancel,
  submitting,
  error,
}: {
  clients: ClientOption[]
  onSubmit: (values: { client_id: string; subject: string; location?: string; po_number?: string }) => void
  onCancel: () => void
  submitting: boolean
  error: string | null
}) {
  const [values, setValues] = useState({ client_id: '', subject: '', location: '', po_number: '' })

  return (
    <form
      className="mt-4"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit({
          client_id: values.client_id,
          subject: values.subject,
          location: values.location || undefined,
          po_number: values.po_number || undefined,
        })
      }}
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Field label="Client" required>
          <select
            className={inputClass}
            value={values.client_id}
            onChange={(e) => setValues((v) => ({ ...v, client_id: e.target.value }))}
            required
          >
            <option value="">Select client…</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.client_code} — {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Subject" required>
          <input
            className={inputClass}
            value={values.subject}
            onChange={(e) => setValues((v) => ({ ...v, subject: e.target.value }))}
            required
            minLength={2}
          />
        </Field>
        <Field label="Location">
          <input
            className={inputClass}
            value={values.location}
            onChange={(e) => setValues((v) => ({ ...v, location: e.target.value }))}
          />
        </Field>
        <Field label="PO Number">
          <input
            className={inputClass}
            value={values.po_number}
            onChange={(e) => setValues((v) => ({ ...v, po_number: e.target.value }))}
          />
        </Field>
      </div>
      {error && <p className="mt-2 text-sm font-medium text-brand">{error}</p>}
      <div className="mt-4 flex items-center gap-2">
        <Button type="submit" disabled={submitting}>
          {submitting ? 'Creating…' : 'Create project'}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
