import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  useCreateProjectApiV1ProjectsPost,
  useDeleteProjectApiV1ProjectsProjectIdDelete,
  useGetProjectStatsApiV1ProjectsStatsGet,
  useListClientsApiV1ClientsGet,
  useListProjectsApiV1ProjectsGet,
  useUploadMediaApiV1MediaPost,
} from '../../shared/api/generated/endpoints'
import type { ClientOut, ProjectCreate, ProjectOut } from '../../shared/api/generated/model'
import { ApiError, apiUrl } from '../../shared/lib/api'
import { formatCurrency, formatDate } from '../../shared/lib/formatters'
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { DataTable, type Column } from '../../shared/ui/DataTable'
import { PageBanner } from '../../shared/ui/PageBanner'
import { Chip, FilterChip, Icon, PanelHead } from '../../shared/ui/Panel'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { Button, Field, inputClass } from '../../shared/ui/form-controls'
import { useAuth } from '../auth/auth'
import { can } from '../auth/permissions'
import { PHOTO_ACCEPT, photoFileError } from './project-photo'

const PAGE_SIZE = 50

/** Lifecycle order for the filter strip — '' means "all". */
const STATUSES = ['', 'inquiry', 'quoting', 'awarded', 'in_progress', 'completed', 'cancelled'] as const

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
const ICON_SEARCH = (
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </>
)

export function ProjectsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const rawStatus = searchParams.get('status') ?? ''
  const statusFilter = (STATUSES as readonly string[]).includes(rawStatus) ? rawStatus : ''
  const clientIdFilter = searchParams.get('client_id') ?? ''
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [showForm, setShowForm] = useState(() => searchParams.get('new') === '1')
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const canWrite = can(user?.role, 'project.write')
  const term = search.trim()

  const { data: statsRes } = useGetProjectStatsApiV1ProjectsStatsGet({
    query: { queryKey: ['projects', 'stats'] },
  })
  const stats = statsRes?.status === 200 ? statsRes.data : undefined

  const { data: projRes, isLoading, error: listError } = useListProjectsApiV1ProjectsGet(
    {
      status: statusFilter || undefined,
      search: term || undefined,
      client_id: clientIdFilter || undefined,
      limit: PAGE_SIZE,
      offset: page * PAGE_SIZE,
    },
    { query: { queryKey: ['projects', 'list', statusFilter, term, clientIdFilter, page] } },
  )
  const rows: ProjectOut[] = projRes?.status === 200 ? projRes.data : []
  const totalHeader = projRes?.status === 200 ? projRes.headers.get('X-Total-Count') : null
  const total = totalHeader ? Number(totalHeader) : rows.length

  const { data: clientsRes } = useListClientsApiV1ClientsGet(
    { limit: 500 },
    { query: { queryKey: ['clients', 'options'] } },
  )
  const clients: ClientOut[] = clientsRes?.status === 200 ? clientsRes.data : []
  const filteredClientName =
    clientIdFilter ? clients.find((c) => c.id === clientIdFilter)?.name ?? null : null

  const createMutation = useCreateProjectApiV1ProjectsPost({
    mutation: {
      onSuccess: (r) => {
        if (r.status !== 201) return
        void queryClient.invalidateQueries({ queryKey: ['projects'] })
        void queryClient.invalidateQueries({ queryKey: ['clients'] })
        navigate(`/projects/${r.data.id}`)
      },
    },
  })

  // Move to bin (soft delete) — cascades to the project's documents (D3) and
  // is blocked with a 409 while issued billings / certificates remain (D2).
  const [binTarget, setBinTarget] = useState<ProjectOut | null>(null)
  const binMutation = useDeleteProjectApiV1ProjectsProjectIdDelete({
    mutation: {
      onSuccess: (r) => {
        if (r.status !== 204) return
        void queryClient.invalidateQueries({ queryKey: ['projects'] })
        void queryClient.invalidateQueries({ queryKey: ['clients'] })
        void queryClient.invalidateQueries({ queryKey: ['bin'] })
        setBinTarget(null)
      },
    },
  })

  function updateFilters(nextStatus: string, nextClientId: string) {
    const next: Record<string, string> = {}
    if (nextStatus) next.status = nextStatus
    if (nextClientId) next.client_id = nextClientId
    setSearchParams(next)
    setPage(0)
  }

  const columns: Column<ProjectOut>[] = [
    {
      key: 'code',
      header: 'Project',
      sortValue: (p) => p.project_code,
      render: (p) => (
        <div>
          <span className="font-mono text-xs font-bold text-brand">{p.project_code}</span>
          {(p.po_number || p.network_no) && (
            <div className="mt-0.5 flex flex-wrap gap-1 font-mono text-[10px] text-steel">
              {p.po_number && <span>PO {p.po_number}</span>}
              {p.network_no && <span>· NET {p.network_no}</span>}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'subject',
      header: 'Subject & client',
      sortValue: (p) => p.subject,
      render: (p) => (
        <div className="min-w-0">
          <div className="font-semibold text-ink">{p.subject}</div>
          <div className="mt-0.5 text-xs text-steel">{p.client_name || '—'}</div>
        </div>
      ),
    },
    {
      key: 'location',
      header: 'Location',
      sortValue: (p) => p.location ?? '',
      render: (p) => <span className="text-ink">{p.location ?? '—'}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (p) => p.status,
      render: (p) => <StatusBadge status={p.status} />,
    },
    {
      key: 'amount',
      header: 'Contract',
      className: 'text-right',
      sortValue: (p) => Number(p.contract_amount),
      render: (p) => (
        <span className="font-mono text-xs font-bold tabular-nums text-ink">
          {formatCurrency(p.contract_amount)}
        </span>
      ),
    },
    {
      key: 'created',
      header: 'Created',
      sortValue: (p) => p.created_at,
      render: (p) => <span className="text-xs text-steel">{formatDate(p.created_at)}</span>,
    },
  ]

  // Row action — hidden entirely without project.write (D6/RBAC)
  if (canWrite) {
    columns.push({
      key: 'actions',
      header: '',
      className: 'w-10',
      render: (p) => (
        <button
          type="button"
          title="Move to bin"
          aria-label={`Move ${p.project_code} to the bin`}
          onClick={(e) => {
            e.stopPropagation() // row click opens the workspace
            setBinTarget(p)
          }}
          className="flex h-7 w-7 items-center justify-center rounded-lg text-steel transition hover:bg-brand-light hover:text-brand"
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
      ),
    })
  }

  return (
    <div>
      <PageBanner
        icon={ICON_BRIEFCASE}
        title="Projects"
        subtitle="Full-lifecycle jobs — inquiry → quoting → awarded → in progress → completed. Issued quotations snapshot the client and anchor all BOM, COC, warranty, and billing records."
        stats={[
          { label: 'Total jobs', value: stats ? stats.total : isLoading ? '—' : total },
          { label: 'Active', value: stats ? stats.active : '—' },
          { label: 'Completed', value: stats ? stats.completed : '—' },
          {
            label: 'Portfolio',
            value: stats ? formatCurrency(stats.portfolio_total) : '—',
          },
        ]}
        actions={
          canWrite ? (
            <Button onClick={() => setShowForm((s) => !s)}>
              {showForm ? 'Cancel' : '+ New project'}
            </Button>
          ) : undefined
        }
      />

      {showForm && canWrite && (
        <div className="tech-card anim-rise mt-3 rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:mt-4 sm:rounded-2xl sm:p-5">
          <PanelHead
            icon={ICON_PLUS}
            title="New project"
            subtitle="Starts at Inquiry stage; contract total updates automatically when the client accepts a quotation"
            right={<Chip>auto-numbered · PRJ-YYYY-NNNN</Chip>}
          />
          <ProjectForm
            key={clientIdFilter || 'new'}
            initialClientId={clientIdFilter}
            clients={clients}
            submitting={createMutation.isPending}
            error={createMutation.error instanceof ApiError ? createMutation.error.message : null}
            onSubmit={(values) => createMutation.mutate({ data: values })}
            onCancel={() => setShowForm(false)}
          />
        </div>
      )}

      <div className="tech-card anim-fade-up delay-2 mt-3 rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:mt-4 sm:rounded-2xl sm:p-5">
        <PanelHead
          icon={ICON_FOLDER}
          title="Project portfolio"
          subtitle="Click any job row to open its lifecycle workspace, documents, and financial ledger"
          right={
            <Chip>
              {rows.length} of {total} shown
            </Chip>
          }
        />

        {/* Search + optional client scope pill */}
        <div className="mt-3.5 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <span
              className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-steel"
              aria-hidden
            >
              <Icon d={ICON_SEARCH} />
            </span>
            <input
              className={`${inputClass} pl-9 pr-8`}
              placeholder="Search by project code, subject, client, PO number, network no., or location…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(0)
              }}
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch('')
                  setPage(0)
                }}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-steel transition-colors hover:bg-label hover:text-ink"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-3.5 w-3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  aria-hidden
                >
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            )}
          </div>

          {clientIdFilter && (
            <button
              type="button"
              onClick={() => updateFilters(statusFilter, '')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-brand/30 bg-brand-light px-3 py-1.5 text-xs font-semibold text-brand transition hover:bg-brand hover:text-white"
            >
              <span>Client: {filteredClientName ?? 'Filtered'}</span>
              <span aria-hidden>×</span>
            </button>
          )}
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {STATUSES.map((s) => (
            <FilterChip
              key={s || 'all'}
              active={statusFilter === s}
              count={s ? stats?.by_status[s] : stats?.total}
              onClick={() => updateFilters(s, clientIdFilter)}
            >
              {s ? s.replace('_', ' ') : 'all'}
            </FilterChip>
          ))}
        </div>

        <div className="mt-3.5">
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(p) => p.id}
            loading={isLoading}
            error={listError}
            onRowClick={(p) => navigate(`/projects/${p.id}`)}
            emptyMessage={
              statusFilter || term || clientIdFilter
                ? 'No projects match the current filter or search.'
                : 'No projects yet — create the first one.'
            }
          />
        </div>

        {total > PAGE_SIZE && (
          <div className="mt-3 flex items-center justify-between text-xs text-steel">
            <span>
              Page {page + 1} of {Math.ceil(total / PAGE_SIZE)}
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button
                variant="secondary"
                disabled={(page + 1) * PAGE_SIZE >= total}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Move to bin — cascade + restore rules explained before committing */}
      <ConfirmDialog
        open={binTarget !== null}
        title={`Move ${binTarget?.project_code ?? 'this project'} to the bin?`}
        message={
          <>
            The project leaves the portfolio but nothing is destroyed — it stays in the Bin
            with its audit record. Its quotations, BOMs, certificates, and billings go to the
            bin with it and come back together when you restore the project.
            <br />
            <br />
            Projects with issued billings or issued/signed certificates are locked (the
            server answers 409) — keep using <span className="font-semibold text-ink">Void</span>{' '}
            for those records.
          </>
        }
        confirmLabel="Move to bin"
        busy={binMutation.isPending}
        error={binMutation.error instanceof ApiError ? binMutation.error.message : null}
        onConfirm={() => {
          if (binTarget) binMutation.mutate({ projectId: binTarget.id })
        }}
        onCancel={() => {
          setBinTarget(null)
          binMutation.reset()
        }}
      />
    </div>
  )
}

/** "102 North Science Ave., Biñan, Laguna" — the client's stored address. */
function clientAddress(c: ClientOut | undefined): string {
  if (!c) return ''
  return [c.address_line1, c.address_line2, c.city, c.region, c.postal_code]
    .filter(Boolean)
    .join(', ')
}

function ProjectForm({
  initialClientId,
  clients,
  onSubmit,
  onCancel,
  submitting,
  error,
}: {
  initialClientId?: string
  clients: ClientOut[]
  onSubmit: (values: ProjectCreate) => void
  onCancel: () => void
  submitting: boolean
  error: string | null
}) {
  // Site location defaults to the selected client's address. We remember the
  // last auto-filled value: while the field still holds it (or is empty), a
  // client change refreshes it — anything typed by hand is left alone.
  const initialLocation = initialClientId
    ? clientAddress(clients.find((c) => c.id === initialClientId))
    : ''
  const autoLocationRef = useRef(initialLocation)
  const [values, setValues] = useState({
    client_id: initialClientId ?? '',
    subject: '',
    location: initialLocation,
    po_number: '',
    network_no: '',
    notes: '',
  })

  function changeClient(clientId: string) {
    const next = clientAddress(clients.find((c) => c.id === clientId))
    // Decide here (event handler), not inside the updater: React re-runs
    // updaters during render, after the ref below already holds `next`.
    const stillAuto = values.location === '' || values.location === autoLocationRef.current
    const location = stillAuto ? next : values.location
    setValues((v) => ({ ...v, client_id: clientId, location }))
    autoLocationRef.current = next
  }

  // --- display picture: pick → instant local preview → upload → media id ---
  const uploadMutation = useUploadMediaApiV1MediaPost()
  const [photo, setPhoto] = useState<{ id: string; url: string } | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  // Revoke the local object URL whenever it is replaced or the form unmounts.
  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    },
    [previewUrl],
  )

  const displayUrl = photo?.url ?? previewUrl

  async function pickPhoto(file: File | undefined) {
    if (!file) return
    const problem = photoFileError(file)
    setPhotoError(problem)
    if (problem) return

    setPhoto(null)
    setPreviewUrl(URL.createObjectURL(file)) // view it right away, before upload
    setUploading(true)
    try {
      const r = await uploadMutation.mutateAsync({ data: { file } })
      if (r.status === 201 && r.data.url) {
        setPhoto({ id: r.data.id, url: r.data.url }) // signed URL takes over
        setPreviewUrl(null)
      } else {
        setPhotoError('Upload failed — please try again.')
      }
    } catch (e) {
      setPhotoError(e instanceof ApiError ? e.message : 'Upload failed — please try again.')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  function clearPhoto() {
    setPhoto(null)
    setPreviewUrl(null)
    setPhotoError(null)
    if (fileRef.current) fileRef.current.value = ''
  }

  return (
    <form
      className="mt-4 space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit({
          client_id: values.client_id,
          subject: values.subject.trim(),
          location: values.location.trim() || undefined,
          po_number: values.po_number.trim() || undefined,
          network_no: values.network_no.trim() || undefined,
          notes: values.notes.trim() || undefined,
          cover_media_id: photo?.id,
        })
      }}
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Field label="Client" required>
          <select
            className={inputClass}
            value={values.client_id}
            onChange={(e) => changeClient(e.target.value)}
            required
          >
            <option value="">Select client…</option>
            {clients
              .filter((c) => c.is_active || c.id === values.client_id)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.client_code} — {c.name}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Subject / scope" required>
          <input
            className={inputClass}
            value={values.subject}
            onChange={(e) => setValues((v) => ({ ...v, subject: e.target.value }))}
            placeholder="e.g. Warehouse canopy replacement"
            required
            minLength={2}
          />
        </Field>
        <Field label="Site location">
          <input
            className={inputClass}
            value={values.location}
            onChange={(e) => setValues((v) => ({ ...v, location: e.target.value }))}
            placeholder="City, facility, or building"
          />
          <span className="mt-1 block text-[11px] text-steel">
            Prefills from the client&rsquo;s address — edit as needed
          </span>
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="PO number">
            <input
              className={inputClass}
              value={values.po_number}
              onChange={(e) => setValues((v) => ({ ...v, po_number: e.target.value }))}
            />
          </Field>
          <Field label="Network no.">
            <input
              className={inputClass}
              value={values.network_no}
              onChange={(e) => setValues((v) => ({ ...v, network_no: e.target.value }))}
            />
          </Field>
        </div>
        <div className="md:col-span-2">
          <Field label="Scope notes (optional)">
            <textarea
              className={inputClass}
              rows={2}
              value={values.notes}
              onChange={(e) => setValues((v) => ({ ...v, notes: e.target.value }))}
              placeholder="Key site constraints, client instructions, or schedule targets…"
            />
          </Field>
        </div>

        {/* Display picture — pick, preview instantly, upload on select */}
        <div className="md:col-span-2">
          <Field label="Project photo (optional)">
            <div className="flex flex-wrap items-start gap-4">
              <div className="relative h-28 w-44 shrink-0 overflow-hidden rounded-xl border border-dashed border-line bg-label/40">
                {displayUrl ? (
                  <img
                    src={apiUrl(displayUrl)}
                    alt="Project photo preview"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="flex h-full w-full flex-col items-center justify-center gap-1 px-2 text-center">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-steel">
                      No photo
                    </span>
                    <span className="text-[11px] text-steel">Shown on the Overview tab</span>
                  </span>
                )}
                {uploading && (
                  <span className="absolute inset-0 flex items-center justify-center bg-white/80 font-mono text-[10px] font-bold uppercase tracking-wider text-brand">
                    Uploading…
                  </span>
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={uploading}
                    onClick={() => fileRef.current?.click()}
                  >
                    {displayUrl ? 'Change photo' : 'Upload photo'}
                  </Button>
                  {displayUrl && (
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={uploading}
                      onClick={() => window.open(apiUrl(displayUrl), '_blank', 'noopener')}
                    >
                      View
                    </Button>
                  )}
                  {displayUrl && (
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={uploading}
                      onClick={clearPhoto}
                    >
                      Remove
                    </Button>
                  )}
                </div>
                <p className="text-xs text-steel">
                  JPG, PNG, WEBP, or GIF up to 20 MB. The picture is displayed on this
                  project&rsquo;s Overview tab.
                </p>
                {photoError && (
                  <p className="text-xs font-medium text-brand">{photoError}</p>
                )}
              </div>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept={PHOTO_ACCEPT}
              className="hidden"
              onChange={(e) => void pickPhoto(e.target.files?.[0])}
            />
          </Field>
        </div>
      </div>
      {error && <p className="text-sm font-medium text-brand">{error}</p>}
      <div className="flex items-center gap-2 pt-1">
        <Button type="submit" disabled={submitting || uploading}>
          {submitting ? 'Creating…' : uploading ? 'Waiting for photo…' : 'Create project'}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
