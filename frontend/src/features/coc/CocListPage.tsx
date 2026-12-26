import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  listCocsApiV1CertificatesCocGet,
  listProjectsApiV1ProjectsGet,
  useDeleteCocApiV1CertificatesCocCocIdDelete,
} from '../../shared/api/generated/endpoints'
import { api, ApiError } from '../../shared/lib/api'
import { fetchAllPages } from '../../shared/lib/fetch-all'
import { formatDate } from '../../shared/lib/formatters'
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { DataTable, type Column } from '../../shared/ui/DataTable'
import { PageBanner } from '../../shared/ui/PageBanner'
import { Chip, PanelHead } from '../../shared/ui/Panel'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { Button, inputClass } from '../../shared/ui/form-controls'
import { useAuth } from '../auth/auth'
import { can } from '../auth/permissions'
import type { CocListItem } from './types'

interface ProjectOption {
  id: string
  project_code: string
  subject: string
}

/** Certificate lifecycle for the filter strip — '' means "all". */
const STATUSES = ['', 'draft', 'issued', 'signed', 'void']

const ICON_AWARD = (
  <>
    <circle cx="12" cy="9" r="5.5" />
    <path d="M8.5 13.8 7 21l5-2.5L17 21l-1.5-7.2" />
  </>
)
const ICON_CERT = (
  <>
    <path d="M5 4h14a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H9l-4 3V5a1 1 0 0 1 1-1Z" />
    <path d="M8.5 8.5h7M8.5 12h4" />
  </>
)

export function CocListPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const canWrite = can(user?.role, 'certificate.write')
  const [statusFilter, setStatusFilter] = useState('')

  // Zero-truncation (audit C2): page through the whole register — the status
  // chips, the "X of Y" counter and the filter operate on every COC, never on
  // a single request's capped first page.
  const { data: cocs = [], isLoading, error: listError } = useQuery({
    queryKey: ['cocs', 'list'],
    queryFn: () => fetchAllPages<CocListItem>((p) => listCocsApiV1CertificatesCocGet(p)),
  })

  // Same for the dropdown: every project must be selectable, however many
  // exist — an unlisted project would silently be missing from New COC.
  const { data: projects = [] } = useQuery({
    queryKey: ['projects', 'options'],
    queryFn: () => fetchAllPages<ProjectOption>((p) => listProjectsApiV1ProjectsGet(p)),
  })

  const projectLabel = (id: string) => {
    const p = projects.find((x) => x.id === id)
    return p ? `${p.project_code} — ${p.subject}` : id
  }

  const createMutation = useMutation({
    mutationFn: (projectId: string) =>
      api.post<CocListItem>('/certificates/coc', {
        project_id: projectId,
      }),
    onSuccess: (coc) => {
      queryClient.invalidateQueries({ queryKey: ['cocs'] })
      navigate(`/certificates/coc/${coc.id}/edit`)
    },
  })

  // Move to bin (soft delete) — drafts only; issued/signed/void stay locked
  // to the void flow (D1/D2).
  const [binTarget, setBinTarget] = useState<CocListItem | null>(null)
  const binMutation = useDeleteCocApiV1CertificatesCocCocIdDelete({
    mutation: {
      onSuccess: (r) => {
        if (r.status !== 204) return
        void queryClient.invalidateQueries({ queryKey: ['cocs'] })
        void queryClient.invalidateQueries({ queryKey: ['bin'] })
        setBinTarget(null)
      },
    },
  })

  /* counts from the full list — chips stay accurate while filtering */
  const counts = new Map<string, number>()
  for (const c of cocs) counts.set(c.status, (counts.get(c.status) ?? 0) + 1)
  const rows = statusFilter ? cocs.filter((c) => c.status === statusFilter) : cocs

  const columns: Column<CocListItem>[] = [
    {
      key: 'coc_no',
      header: 'COC No.',
      render: (c) => (
        <span className="font-mono text-xs font-semibold text-brand">{c.coc_no}</span>
      ),
    },
    {
      key: 'subject',
      header: 'Subject',
      render: (c) => <span className="font-medium text-ink">{c.subject}</span>,
    },
    {
      key: 'project',
      header: 'Project',
      render: (c) => <span className="text-xs text-steel">{projectLabel(c.project_id)}</span>,
    },
    { key: 'status', header: 'Status', render: (c) => <StatusBadge status={c.status} /> },
    {
      key: 'issued',
      header: 'Issued',
      render: (c) => <span className="text-steel">{formatDate(c.issue_date)}</span>,
    },
    {
      key: 'created',
      header: 'Created',
      render: (c) => <span className="text-steel">{formatDate(c.created_at)}</span>,
    },
  ]

  // Row action — drafts move to the bin; locked states explain themselves (D2)
  if (canWrite) {
    columns.push({
      key: 'actions',
      header: '',
      className: 'w-10',
      render: (c) => {
        const locked = c.status !== 'draft'
        return (
          <button
            type="button"
            disabled={locked}
            title={
              locked
                ? 'Issued, signed, and void certificates are locked — use Void instead'
                : 'Move to bin'
            }
            aria-label={`Move ${c.coc_no} to the bin`}
            onClick={(e) => {
              e.stopPropagation() // row click opens the certificate
              setBinTarget(c)
            }}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-steel transition hover:bg-brand-light hover:text-brand disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-steel"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
            </svg>
          </button>
        )
      },
    })
  }

  return (
    <div>
      <PageBanner
        icon={ICON_AWARD}
        title="Certificates of Completion"
        subtitle="Issue COCs that snapshot the client, scope of work and completion date. Issued and signed certificates are immutable."
        stats={[
          { label: 'Total', value: isLoading ? '—' : cocs.length },
          { label: 'Draft', value: isLoading ? '—' : (counts.get('draft') ?? 0) },
          { label: 'Issued', value: isLoading ? '—' : (counts.get('issued') ?? 0) },
          { label: 'Signed', value: isLoading ? '—' : (counts.get('signed') ?? 0) },
        ]}
        actions={
          !canWrite ? undefined : projects.length === 0 ? (
            <span className="text-xs font-medium text-white/60">Create a project first</span>
          ) : (
            <NewCocButton
              projects={projects}
              disabled={createMutation.isPending}
              error={createMutation.error instanceof ApiError ? createMutation.error.message : null}
              onCreate={(projectId) => createMutation.mutate(projectId)}
            />
          )
        }
      />

      <div className="tech-card anim-fade-up delay-2 mt-3 rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:mt-4 sm:rounded-2xl sm:p-5">
        <PanelHead
          icon={ICON_CERT}
          title="COC register"
          right={
            <Chip>
              {rows.length} of {cocs.length} shown
            </Chip>
          }
        />

        <div className="mt-3.5 flex flex-wrap gap-1.5">
          {STATUSES.map((s) => {
            const count = s ? (counts.get(s) ?? 0) : cocs.length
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
                {s || 'all'}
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
            rowKey={(c) => c.id}
            loading={isLoading}
            error={listError}
            onRowClick={(c) => navigate(`/certificates/coc/${c.id}`)}
            emptyMessage={
              statusFilter
                ? 'No certificates with this status.'
                : 'No COCs yet — create the first one.'
            }
          />
        </div>
      </div>

      {/* Move to bin — drafts only; locked states never reach this dialog */}
      <ConfirmDialog
        open={binTarget !== null}
        title={`Move ${binTarget?.coc_no ?? 'this certificate'} to the bin?`}
        message={
          <>
            The draft certificate leaves the register but nothing is destroyed — it stays in
            the Bin with its audit record and can be restored at any time.
            <br />
            <br />
            Issued, signed, and void certificates are permanent records and cannot enter the
            bin; mistake-recovery for those stays on the{' '}
            <span className="font-semibold text-ink">Void</span> flow.
          </>
        }
        confirmLabel="Move to bin"
        busy={binMutation.isPending}
        error={binMutation.error instanceof ApiError ? binMutation.error.message : null}
        onConfirm={() => {
          if (binTarget) binMutation.mutate({ cocId: binTarget.id })
        }}
        onCancel={() => {
          setBinTarget(null)
          binMutation.reset()
        }}
      />
    </div>
  )
}

function NewCocButton({
  projects,
  disabled,
  error,
  onCreate,
}: {
  projects: ProjectOption[]
  disabled: boolean
  error: string | null
  onCreate: (projectId: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [projectId, setProjectId] = useState('')

  if (!open) {
    return (
      <span className="flex items-center gap-2">
        {error && <span className="text-xs font-medium text-white/70">{error}</span>}
        <Button onClick={() => setOpen(true)}>+ New COC</Button>
      </span>
    )
  }

  return (
    <span className="anim-fade flex flex-wrap items-center gap-2">
      {error && <span className="text-xs font-medium text-white/70">{error}</span>}
      <select
        className={`${inputClass} w-auto min-w-[15rem]`}
        value={projectId}
        onChange={(e) => setProjectId(e.target.value)}
        autoFocus
      >
        <option value="">Select project…</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.project_code} — {p.subject}
          </option>
        ))}
      </select>
      <Button
        onClick={() => {
          if (projectId) onCreate(projectId)
        }}
        disabled={disabled || !projectId}
      >
        {disabled ? 'Creating…' : 'Create COC'}
      </Button>
      <Button variant="secondary" onClick={() => setOpen(false)}>
        Cancel
      </Button>
    </span>
  )
}
