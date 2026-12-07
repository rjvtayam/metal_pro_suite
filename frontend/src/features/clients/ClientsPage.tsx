import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import {
  useCreateClientApiV1ClientsPost,
  useListClientsApiV1ClientsGet,
} from '../../shared/api/generated/endpoints'
import type { ClientCreate, ClientOut } from '../../shared/api/generated/model'
import { ApiError } from '../../shared/lib/api'
import { DataTable, type Column } from '../../shared/ui/DataTable'
import { PageBanner } from '../../shared/ui/PageBanner'
import { Chip, Icon, PanelHead } from '../../shared/ui/Panel'
import { Badge } from '../../shared/ui/StatusBadge'
import { Button, Field, inputClass } from '../../shared/ui/form-controls'
import { useAuth } from '../auth/auth'
import { can } from '../auth/permissions'

const PAGE_SIZE = 50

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

const columns: Column<ClientOut>[] = [
  {
    key: 'client',
    header: 'Client',
    render: (c) => (
      <span className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-light text-xs font-bold text-brand">
          {c.name.slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0">
          <span className="block truncate font-medium text-ink">{c.name}</span>
          <span className="block font-mono text-[11px] text-steel">{c.client_code}</span>
        </span>
      </span>
    ),
  },
  { key: 'city', header: 'City', render: (c) => c.city ?? '—' },
  {
    key: 'tin',
    header: 'TIN',
    render: (c) => <span className="font-mono text-xs">{c.tin ?? '—'}</span>,
  },
  {
    key: 'phone',
    header: 'Phone',
    render: (c) => <span className="text-steel">{c.phone ?? '—'}</span>,
  },
  {
    key: 'email',
    header: 'Email',
    render: (c) =>
      c.email ? (
        <a
          className="text-brand hover:underline"
          href={`mailto:${c.email}`}
          onClick={(e) => e.stopPropagation()}
        >
          {c.email}
        </a>
      ) : (
        '—'
      ),
  },
  {
    key: 'state',
    header: 'State',
    render: (c) => (
      <Badge tone={c.is_active ? 'green' : 'grey'}>{c.is_active ? 'Active' : 'Archived'}</Badge>
    ),
  },
]

export function ClientsPage() {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [showForm, setShowForm] = useState(false)
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const canWrite = can(user?.role, 'client.write')

  const term = search.trim()
  const { data: listRes, isLoading } = useListClientsApiV1ClientsGet(
    { limit: PAGE_SIZE, offset: page * PAGE_SIZE, search: term || undefined },
    { query: { queryKey: ['clients', 'list', page, term] } },
  )

  const rows: ClientOut[] = listRes?.status === 200 ? listRes.data : []
  const totalHeader = listRes?.status === 200 ? listRes.headers.get('X-Total-Count') : null
  const total = totalHeader ? Number(totalHeader) : rows.length
  const activeCount = rows.filter((c) => c.is_active).length
  const archivedCount = rows.length - activeCount

  const createMutation = useCreateClientApiV1ClientsPost({
    mutation: {
      onSuccess: (r) => {
        if (r.status !== 201) return
        void queryClient.invalidateQueries({ queryKey: ['clients'] })
        setShowForm(false)
      },
    },
  })

  return (
    <div>
      <PageBanner
        icon={ICON_USERS}
        title="Clients"
        subtitle="Master records — every quotation, certificate and billing snapshots the client's name and address at issue."
        stats={[
          { label: 'Total', value: isLoading ? '—' : total },
          { label: 'Active (page)', value: isLoading ? '—' : activeCount },
          { label: 'Archived (page)', value: isLoading ? '—' : archivedCount },
        ]}
        actions={
          canWrite ? (
            <Button onClick={() => setShowForm((s) => !s)}>
              {showForm ? 'Cancel' : '+ New client'}
            </Button>
          ) : undefined
        }
      />

      {showForm && canWrite && (
        <div className="tech-card anim-rise mt-4 rounded-2xl border border-line/60 bg-white p-5 shadow-[0_1px_3px_rgba(15,15,20,0.06)]">
          <PanelHead
            icon={ICON_USER_PLUS}
            title="New client"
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

      <div className="tech-card anim-fade-up delay-2 mt-4 rounded-2xl border border-line/60 bg-white p-5 shadow-[0_1px_3px_rgba(15,15,20,0.06)]">
        <PanelHead
          icon={ICON_USERS}
          title="Client directory"
          right={
            <Chip>
              {rows.length} of {total} shown
            </Chip>
          }
        />

        <div className="relative mt-3.5">
          <span
            className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-steel"
            aria-hidden
          >
            <Icon d={ICON_SEARCH} />
          </span>
          <input
            className={`${inputClass} pl-9`}
            placeholder="Search clients by name…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(0)
            }}
          />
          {search && (
            <button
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

        <div className="mt-3.5">
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(c) => c.id}
            loading={isLoading}
            emptyMessage={
              term
                ? `No clients match “${term}”.`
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
  const [values, setValues] = useState<ClientCreate>({ name: '' })
  const set = (key: keyof ClientCreate) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setValues((v) => ({ ...v, [key]: e.target.value }))

  return (
    <form
      className="mt-4"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit(values)
      }}
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Field label="Name" required>
          <input className={inputClass} value={values.name} onChange={set('name')} required minLength={2} />
        </Field>
        <Field label="Address">
          <input className={inputClass} value={values.address_line1 ?? ''} onChange={set('address_line1')} />
        </Field>
        <Field label="City">
          <input className={inputClass} value={values.city ?? ''} onChange={set('city')} />
        </Field>
        <Field label="TIN">
          <input className={inputClass} value={values.tin ?? ''} onChange={set('tin')} />
        </Field>
        <Field label="Phone">
          <input className={inputClass} value={values.phone ?? ''} onChange={set('phone')} />
        </Field>
        <Field label="Email">
          <input className={inputClass} type="email" value={values.email ?? ''} onChange={set('email')} />
        </Field>
      </div>
      {error && <p className="mt-2 text-sm font-medium text-brand">{error}</p>}
      <div className="mt-4 flex items-center gap-2">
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
