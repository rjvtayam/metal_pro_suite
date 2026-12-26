import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  useCreateClientApiV1ClientsPost,
  useGetClientStatsApiV1ClientsStatsGet,
  useListClientsApiV1ClientsGet,
} from '../../shared/api/generated/endpoints'
import type { ClientCreate, ClientOut } from '../../shared/api/generated/model'
import { ApiError } from '../../shared/lib/api'
import { formatCurrency } from '../../shared/lib/formatters'
import { DataTable, type Column } from '../../shared/ui/DataTable'
import { PageBanner } from '../../shared/ui/PageBanner'
import { Chip, FilterChip, Icon, PanelHead, StatTile } from '../../shared/ui/Panel'
import { Badge } from '../../shared/ui/StatusBadge'
import { Button, Field, inputClass } from '../../shared/ui/form-controls'
import { useAuth } from '../auth/auth'
import { can } from '../auth/permissions'
import { ClientDrawer } from './ClientDrawer'

const PAGE_SIZE = 50
type ActiveFilter = 'all' | 'active' | 'archived'

const ICON_USERS = (
  <>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 11a3 3 0 1 0 0-6M17.5 20a5.6 5.6 0 0 0-2-4.3" />
  </>
)
const ICON_SEARCH = (
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </>
)
const ICON_USER_PLUS = (
  <>
    <circle cx="10" cy="8" r="3.5" />
    <path d="M3.5 20a6.5 6.5 0 0 1 13 0M19 8v6M22 11h-6" />
  </>
)
const ICON_BRIEFCASE = (
  <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M4 7h16a1 1 0 0 1 1 1v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a1 1 0 0 1 1-1Z" />
)
const ICON_MONEY = (
  <>
    <rect x="3" y="6" width="18" height="13" rx="2" />
    <path d="M3 10h18M16 14.5h2" />
  </>
)
const ICON_CONTACT = (
  <>
    <rect x="4" y="4" width="16" height="16" rx="2" />
    <circle cx="12" cy="10" r="2.5" />
    <path d="M8 17a4 4 0 0 1 8 0" />
  </>
)

const columns: Column<ClientOut>[] = [
  {
    key: 'client',
    header: 'Client',
    sortValue: (c) => c.name,
    render: (c) => (
      <span className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-light text-xs font-bold text-brand">
          {c.name.slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0 max-w-[160px] lg:max-w-[150px] xl:max-w-none">
          <span className="block truncate font-semibold text-ink">{c.name}</span>
          <span className="block font-mono text-[11px] text-steel">{c.client_code}</span>
        </span>
      </span>
    ),
  },
  {
    key: 'city',
    header: 'Location',
    sortValue: (c) => c.city ?? '',
    render: (c) => (
      <span className="text-ink">
        {[c.city, c.region].filter(Boolean).join(', ') || '—'}
      </span>
    ),
  },
  {
    key: 'projects',
    header: 'Projects',
    className: 'text-right',
    sortValue: (c) => c.projects_count ?? 0,
    render: (c) => (
      <span className="inline-flex min-w-[24px] justify-center rounded-full bg-label px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-ink">
        {c.projects_count ?? 0}
      </span>
    ),
  },
  {
    key: 'contract',
    header: 'Contract total',
    className: 'text-right',
    sortValue: (c) => Number(c.contract_total ?? 0),
    render: (c) => (
      <span className="font-mono text-xs font-semibold tabular-nums text-ink">
        {formatCurrency(c.contract_total ?? '0.00')}
      </span>
    ),
  },
  {
    key: 'tin',
    header: 'TIN',
    className: 'hidden xl:table-cell',
    render: (c) => <span className="font-mono text-xs text-steel">{c.tin ?? '—'}</span>,
  },
  {
    key: 'contact',
    header: 'Contact',
    className: 'hidden lg:table-cell',
    render: (c) => (
      <div className="min-w-0 text-xs">
        <div className="text-steel">{c.phone ?? '—'}</div>
        {c.email && (
          <a
            className="block truncate text-brand hover:underline"
            href={`mailto:${c.email}`}
            onClick={(e) => e.stopPropagation()}
          >
            {c.email}
          </a>
        )}
      </div>
    ),
  },
  {
    key: 'state',
    header: 'State',
    sortValue: (c) => (c.is_active ? 1 : 0),
    render: (c) => (
      <Badge tone={c.is_active ? 'green' : 'grey'}>{c.is_active ? 'Active' : 'Archived'}</Badge>
    ),
  },
]

export function ClientsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedClientId = searchParams.get('client_id')
  const [search, setSearch] = useState('')
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>('all')
  const [page, setPage] = useState(0)
  const [showForm, setShowForm] = useState(false)
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const role = user?.role ?? null
  const canWrite = can(role, 'client.write')
  const canCreateProject = can(role, 'project.write')

  const isActiveParam =
    activeFilter === 'active' ? true : activeFilter === 'archived' ? false : undefined

  const term = search.trim()
  const { data: statsRes } = useGetClientStatsApiV1ClientsStatsGet({
    query: { queryKey: ['clients', 'stats'] },
  })
  const stats = statsRes?.status === 200 ? statsRes.data : undefined

  const { data: listRes, isLoading, error: listError } = useListClientsApiV1ClientsGet(
    {
      limit: PAGE_SIZE,
      offset: page * PAGE_SIZE,
      search: term || undefined,
      is_active: isActiveParam,
    },
    { query: { queryKey: ['clients', 'list', page, term, activeFilter] } },
  )

  const rows: ClientOut[] = listRes?.status === 200 ? listRes.data : []
  const totalHeader = listRes?.status === 200 ? listRes.headers.get('X-Total-Count') : null
  const total = totalHeader ? Number(totalHeader) : rows.length

  const createMutation = useCreateClientApiV1ClientsPost({
    mutation: {
      onSuccess: (r) => {
        if (r.status !== 201) return
        void queryClient.invalidateQueries({ queryKey: ['clients'] })
        setShowForm(false)
        setSearchParams({ client_id: r.data.id })
      },
    },
  })

  const activePct =
    stats && stats.total > 0 ? Math.round((stats.active / stats.total) * 100) : 0
  const engagementPct =
    stats && stats.total > 0 ? Math.round((stats.with_projects / stats.total) * 100) : 0

  return (
    <div className="space-y-4">
      <PageBanner
        icon={ICON_USERS}
        title="Clients"
        subtitle="Master customer records — quotations, certificates, and progress billings snapshot each client's legal name, TIN, and address at issue."
        stats={[
          { label: 'Total clients', value: stats ? stats.total : isLoading ? '—' : total },
          { label: 'Active', value: stats ? stats.active : '—' },
          { label: 'With projects', value: stats ? stats.with_projects : '—' },
          {
            label: 'Portfolio',
            value: stats ? formatCurrency(stats.portfolio_total ?? '0.00') : '—',
          },
        ]}
        actions={
          canWrite ? (
            <Button onClick={() => setShowForm((s) => !s)}>
              {showForm ? 'Cancel' : '+ New client'}
            </Button>
          ) : undefined
        }
      />

      {/* ---------------------------------------------------- row 1 — KPI tiles */}
      <section className="grid grid-cols-2 gap-2.5 sm:gap-4 xl:grid-cols-4">
        <StatTile
          label="Registered clients"
          value={stats ? stats.total : total}
          tone="red"
          delay={1}
          loading={isLoading && !stats}
          icon={ICON_USERS}
          badge={stats ? `${stats.active} active` : undefined}
          progressPct={activePct}
          sublabel={stats ? `${stats.archived} archived accounts` : 'Master customer directory'}
        />
        <StatTile
          label="Engaged accounts"
          value={stats ? stats.with_projects : 0}
          tone="blue"
          delay={2}
          loading={isLoading && !stats}
          icon={ICON_BRIEFCASE}
          badge={`${engagementPct}% linked`}
          progressPct={engagementPct}
          sublabel={
            stats
              ? `${Math.max(0, stats.total - stats.with_projects)} accounts without projects`
              : 'Clients with active or past jobs'
          }
        />
        <StatTile
          label="Client contract value"
          value={formatCurrency(stats?.portfolio_total ?? '0.00')}
          tone="green"
          delay={3}
          loading={isLoading && !stats}
          icon={ICON_MONEY}
          badge="Portfolio"
          progressPct={engagementPct}
          sublabel="Combined project contract value"
        />
        <StatTile
          label="Point contacts"
          value={stats?.contacts_total ?? 0}
          tone="amber"
          delay={4}
          loading={isLoading && !stats}
          icon={ICON_CONTACT}
          badge="Directory"
          sublabel="Procurement & site representatives"
        />
      </section>

      {showForm && canWrite && (
        <div className="tech-card anim-rise rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
          <PanelHead
            icon={ICON_USER_PLUS}
            title="New client"
            subtitle="Registered with company profile, billing address, and optional primary contact"
            right={<Chip>auto-numbered · CLT-YYYY-NNNN</Chip>}
          />
          <ClientForm
            submitting={createMutation.isPending}
            error={createMutation.error instanceof ApiError ? createMutation.error.message : null}
            onSubmit={(values) => createMutation.mutate({ data: values })}
            onCancel={() => setShowForm(false)}
          />
        </div>
      )}

      <div className="tech-card anim-fade-up delay-2 rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
        <PanelHead
          icon={ICON_USERS}
          title="Client directory"
          subtitle="Click any client row to inspect contacts, edit master fields, or view linked projects"
          right={
            <Chip>
              {rows.length} of {total} shown
            </Chip>
          }
        />

        <div className="mt-3.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <span
              className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-steel"
              aria-hidden
            >
              <Icon d={ICON_SEARCH} />
            </span>
            <input
              className={`${inputClass} pl-9 pr-8`}
              placeholder="Search by company name, client code, city, or TIN…"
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

          <div className="flex flex-wrap items-center gap-1.5">
            <FilterChip
              active={activeFilter === 'all'}
              count={stats?.total}
              onClick={() => {
                setActiveFilter('all')
                setPage(0)
              }}
            >
              All
            </FilterChip>
            <FilterChip
              active={activeFilter === 'active'}
              count={stats?.active}
              onClick={() => {
                setActiveFilter('active')
                setPage(0)
              }}
            >
              Active
            </FilterChip>
            <FilterChip
              active={activeFilter === 'archived'}
              count={stats?.archived}
              onClick={() => {
                setActiveFilter('archived')
                setPage(0)
              }}
            >
              Archived
            </FilterChip>
          </div>
        </div>

        <div className="mt-3.5">
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(c) => c.id}
            loading={isLoading}
            error={listError}
            onRowClick={(c) => setSearchParams({ client_id: c.id })}
            emptyMessage={
              term || activeFilter !== 'all'
                ? 'No clients match the current search or filter.'
                : 'No clients yet — create the first one.'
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

      <ClientDrawer
        key={selectedClientId ?? 'closed'}
        clientId={selectedClientId}
        onClose={() => setSearchParams({})}
        canWriteClient={canWrite}
        canCreateProject={canCreateProject}
      />
    </div>
  )
}

function ClientForm({
  onSubmit,
  onCancel,
  submitting,
  error,
}: {
  onSubmit: (values: ClientCreate) => void
  onCancel: () => void
  submitting: boolean
  error: string | null
}) {
  const [values, setValues] = useState({
    name: '',
    tin: '',
    phone: '',
    email: '',
    address_line1: '',
    address_line2: '',
    city: '',
    region: '',
    postal_code: '',
    contact_name: '',
    contact_position: '',
    contact_phone: '',
    contact_email: '',
  })

  const set = (key: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setValues((v) => ({ ...v, [key]: e.target.value }))

  return (
    <form
      className="mt-4 space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        const trimmedContact = values.contact_name.trim()
        onSubmit({
          name: values.name.trim(),
          tin: values.tin.trim() || undefined,
          phone: values.phone.trim() || undefined,
          email: values.email.trim() || undefined,
          address_line1: values.address_line1.trim() || undefined,
          address_line2: values.address_line2.trim() || undefined,
          city: values.city.trim() || undefined,
          region: values.region.trim() || undefined,
          postal_code: values.postal_code.trim() || undefined,
          contacts: trimmedContact
            ? [
                {
                  name: trimmedContact,
                  position: values.contact_position.trim() || undefined,
                  phone: values.contact_phone.trim() || undefined,
                  email: values.contact_email.trim() || undefined,
                  is_primary: true,
                },
              ]
            : [],
        })
      }}
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Field label="Company name" required>
          <input className={inputClass} value={values.name} onChange={set('name')} required minLength={2} />
        </Field>
        <Field label="BIR TIN">
          <input className={inputClass} value={values.tin} onChange={set('tin')} placeholder="000-000-000-000" />
        </Field>
        <Field label="Main phone">
          <input className={inputClass} value={values.phone} onChange={set('phone')} />
        </Field>
        <Field label="Main email">
          <input className={inputClass} type="email" value={values.email} onChange={set('email')} />
        </Field>
        <Field label="Address line 1">
          <input className={inputClass} value={values.address_line1} onChange={set('address_line1')} />
        </Field>
        <Field label="Address line 2">
          <input className={inputClass} value={values.address_line2} onChange={set('address_line2')} />
        </Field>
        <Field label="City / Municipality">
          <input className={inputClass} value={values.city} onChange={set('city')} />
        </Field>
        <Field label="Province / Region">
          <input className={inputClass} value={values.region} onChange={set('region')} />
        </Field>
        <Field label="Postal code">
          <input className={inputClass} value={values.postal_code} onChange={set('postal_code')} />
        </Field>
      </div>

      <div className="rounded-xl border border-line/60 bg-label/30 p-3.5">
        <div className="mb-2.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-steel">
          Primary contact (optional)
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <Field label="Contact name">
            <input className={inputClass} value={values.contact_name} onChange={set('contact_name')} />
          </Field>
          <Field label="Role / Position">
            <input className={inputClass} value={values.contact_position} onChange={set('contact_position')} />
          </Field>
          <Field label="Direct phone">
            <input className={inputClass} value={values.contact_phone} onChange={set('contact_phone')} />
          </Field>
          <Field label="Direct email">
            <input className={inputClass} type="email" value={values.contact_email} onChange={set('contact_email')} />
          </Field>
        </div>
      </div>

      {error && <p className="text-sm font-medium text-brand">{error}</p>}
      <div className="flex items-center gap-2">
        <Button type="submit" disabled={submitting}>
          {submitting ? 'Saving…' : 'Save client'}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
