/**
 * Bin page (/bin) — every soft-deleted record across the seven modules.
 *
 * Plan: docs/SOFT_DELETE_PLAN.md §4.4
 * - Tabs with count chips come from `GET /bin` `counts` (D6: the server only
 *   returns entities the role may read, so hidden tabs never appear).
 * - One-click **Restore** per row; D4-blocked rows show the server-computed
 *   `block_reason` instead of a button ("restore the parent first").
 * - D7 (admin only): **Delete forever** per row — type-DELETE confirmation,
 *   then `DELETE /bin/{entity}/{id}` removes the record and everything the
 *   D3 cascade put in the bin with it (the response lists what went, so the
 *   right entity caches are invalidated).
 * - `limit: 500` — the zero-truncation rule for every list in the suite.
 * - Restore keeps the row's number (D5) and re-invalidates the entity list
 *   plus the global `['bin']` key the header badge reads.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { BinItemOut } from '../../shared/api/generated/model'
import { api, ApiError } from '../../shared/lib/api'
import { formatDate } from '../../shared/lib/formatters'
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { DataTable, type Column } from '../../shared/ui/DataTable'
import { PageBanner } from '../../shared/ui/PageBanner'
import { Chip, FilterChip, PanelHead } from '../../shared/ui/Panel'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { Button } from '../../shared/ui/form-controls'
import { useAuth } from '../auth/auth'
import { can } from '../auth/permissions'
import { BIN_QUERY_KEY, fetchBin } from './bin-query'

interface EntityMeta {
  label: string
  /** REST module prefix used by POST /{module}/{id}/restore */
  path: string
  /** permission required to press Restore (D6 write side) */
  permission: string
}

const ENTITIES: Record<string, EntityMeta> = {
  client: { label: 'Clients', path: 'clients', permission: 'client.write' },
  project: { label: 'Projects', path: 'projects', permission: 'project.write' },
  quotation: { label: 'Quotations', path: 'quotations', permission: 'quotation.write' },
  bom: { label: 'BOM', path: 'boms', permission: 'bom.write' },
  coc: { label: 'COC', path: 'certificates/coc', permission: 'certificate.write' },
  wac: { label: 'WAC', path: 'certificates/wac', permission: 'certificate.write' },
  billing: { label: 'Billing', path: 'billings', permission: 'billing.write' },
}

/** Tab order — 'all' first, then the seven modules. */
const TABS = ['all', ...Object.keys(ENTITIES)] as const

/** Query key that holds each entity's live list (restores must refresh it). */
const ENTITY_QUERY_KEY: Record<string, string> = {
  client: 'clients',
  project: 'projects',
  quotation: 'quotations',
  bom: 'boms',
  coc: 'cocs',
  wac: 'wacs',
  billing: 'billings',
}

const ICON_BIN = (
  <>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
  </>
)

function msg(err: unknown): string | null {
  if (err instanceof ApiError) return err.message
  if (err instanceof Error) return err.message
  return null
}

export function BinPage() {
  const { user } = useAuth()
  const role = user?.role ?? null
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<(typeof TABS)[number]>('all')

  // Zero-truncation (audit C2): `fetchBin` walks `offset` until a short page
  // so the bin never drops rows past one request's limit. `counts` come back
  // whole on every page (the server computes them independently of the
  // window), so tabs, chips and the banner stay exact at any size. The key is
  // shared with the header badge — one cache entry, one fetcher.
  const { data: bin, isLoading, error: loadError } = useQuery({
    queryKey: BIN_QUERY_KEY,
    staleTime: 60_000,
    queryFn: fetchBin,
  })
  const items = bin?.items ?? []
  const counts = bin?.counts ?? {}

  const rows = tab === 'all' ? items : items.filter((i) => i.entity === tab)
  const totalCount = Object.values(counts).reduce((s, n) => s + n, 0)

  // Restore: one endpoint shape for all seven modules (see ENTITIES.path).
  const restore = useMutation({
    mutationFn: (item: BinItemOut) =>
      api.post<unknown>(`/${ENTITIES[item.entity].path}/${item.id}/restore`, {}),
    onSuccess: (_r, item) => {
      void queryClient.invalidateQueries({ queryKey: ['bin'] })
      void queryClient.invalidateQueries({ queryKey: [ENTITY_QUERY_KEY[item.entity]] })
    },
  })
  const restoreError = msg(restore.error)
  const restoringId = restore.isPending ? restore.variables?.id : undefined

  // D7 (admin only): permanent delete behind a type-DELETE confirmation.
  const [purgeTarget, setPurgeTarget] = useState<BinItemOut | null>(null)
  const purge = useMutation({
    mutationFn: (item: BinItemOut) =>
      api.delete<{ purged: Record<string, number> }>(`/bin/${item.entity}/${item.id}`),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['bin'] })
      // A client/project purge empties several tabs at once — invalidate
      // every entity the server reports as removed.
      for (const e of Object.keys(res?.purged ?? {})) {
        const key = ENTITY_QUERY_KEY[e]
        if (key) void queryClient.invalidateQueries({ queryKey: [key] })
      }
      setPurgeTarget(null)
    },
  })
  const purgeError = msg(purge.error)
  const isAdmin = can(role, '*')

  const columns: Column<BinItemOut>[] = [
    {
      key: 'code',
      header: 'Record',
      sortValue: (i) => i.code,
      render: (i) => (
        <span className="min-w-0">
          <span className="block font-mono text-xs font-bold text-brand">{i.code}</span>
          <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-wider text-steel">
            {ENTITIES[i.entity]?.label ?? i.entity}
          </span>
        </span>
      ),
    },
    {
      key: 'title',
      header: 'Title',
      sortValue: (i) => i.title ?? '',
      render: (i) => <span className="font-medium text-ink">{i.title ?? '—'}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (i) => i.status ?? '',
      render: (i) => (i.status ? <StatusBadge status={i.status} /> : <span className="text-steel">—</span>),
    },
    {
      key: 'project',
      header: 'Project',
      sortValue: (i) => i.project_code ?? '',
      render: (i) => (
        <span className="font-mono text-xs text-steel">{i.project_code ?? '—'}</span>
      ),
    },
    {
      key: 'deleted',
      header: 'Deleted',
      sortValue: (i) => i.deleted_at,
      render: (i) => <span className="text-steel">{formatDate(i.deleted_at)}</span>,
    },
    {
      key: 'actor',
      header: 'Deleted by',
      sortValue: (i) => i.deleted_by ?? '',
      render: (i) => <span className="text-steel">{i.deleted_by ?? '—'}</span>,
    },
    {
      key: 'actions',
      header: '',
      className: 'w-44',
      render: (i) => {
        const meta = ENTITIES[i.entity]
        const allowed = meta ? can(role, meta.permission) : false
        const showRestore = allowed && i.restorable !== false
        const blocked = i.restorable === false
        // D6: no {module}.write → no Restore; D7: admin always gets Delete
        // (purge never needs the parent to be live — only restore does).
        if (!showRestore && !isAdmin) {
          return blocked ? (
            <span
              className="block text-[11px] leading-snug text-steel"
              title={i.block_reason ?? 'Restore is currently blocked'}
            >
              {i.block_reason ?? 'Restore blocked'}
            </span>
          ) : null
        }
        return (
          <div className="flex flex-col gap-1">
            {blocked && (
              <span
                className="block text-[11px] leading-snug text-steel"
                title={i.block_reason ?? 'Restore is currently blocked'}
              >
                {i.block_reason ?? 'Restore blocked'}
              </span>
            )}
            <div className="flex flex-wrap items-center gap-1.5">
              {showRestore && (
                <Button
                  onClick={() => restore.mutate(i)}
                  disabled={restore.isPending}
                  title="Put this record back where it belongs"
                >
                  {restoringId === i.id ? 'Restoring…' : 'Restore'}
                </Button>
              )}
              {isAdmin && (
                <Button
                  variant="danger"
                  onClick={() => {
                    purge.reset()
                    setPurgeTarget(i)
                  }}
                  disabled={purge.isPending}
                  title="Delete forever — this cannot be undone"
                >
                  Delete
                </Button>
              )}
            </div>
          </div>
        )
      },
    },
  ]

  return (
    <div className="space-y-4">
      <PageBanner
        icon={ICON_BIN}
        title="Bin"
        subtitle={
          isAdmin
            ? 'Soft-deleted records from every module. Restore a record, or delete it forever — this cannot be undone; its number is never reused.'
            : 'Soft-deleted records from every module — nothing is ever destroyed. Restore a record, or leave it here; its number is never reused.'
        }
        stats={[
          { label: 'In the bin', value: isLoading ? '—' : totalCount },
          {
            label: 'Restorable',
            value: isLoading ? '—' : items.filter((i) => i.restorable !== false).length,
          },
          {
            label: 'Blocked',
            value: isLoading ? '—' : items.filter((i) => i.restorable === false).length,
          },
          { label: 'Modules', value: isLoading ? '—' : Object.keys(counts).length },
        ]}
      />

      <div className="tech-card anim-fade-up delay-2 rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
        <PanelHead
          icon={ICON_BIN}
          title="Deleted records"
          subtitle="Blocked rows explain which parent must be restored first"
          right={
            <Chip>
              {rows.length} of {items.length} shown
            </Chip>
          }
        />

        <div className="mt-3.5 flex flex-wrap gap-1.5">
          {TABS.map((t) => {
            const count = t === 'all' ? totalCount : (counts[t] ?? 0)
            // D6: never show a tab for an entity the server didn't return
            if (t !== 'all' && counts[t] === undefined) return null
            return (
              <FilterChip key={t} active={tab === t} count={count} onClick={() => setTab(t)}>
                {t === 'all' ? 'all' : (ENTITIES[t]?.label ?? t)}
              </FilterChip>
            )
          })}
        </div>

        <div className="mt-3.5">
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(i) => `${i.entity}:${i.id}`}
            loading={isLoading}
            error={loadError}
            emptyMessage={
              tab === 'all'
                ? 'The bin is empty — nothing has been deleted.'
                : `No binned ${ENTITIES[tab]?.label ?? tab} yet.`
            }
          />
        </div>

        {restoreError && (
          <p className="mt-3 rounded-xl border border-brand/30 bg-brand-light px-3.5 py-2 text-xs font-medium text-brand">
            {restoreError}
          </p>
        )}
        {purgeError && (
          <p className="mt-3 rounded-xl border border-brand/30 bg-brand-light px-3.5 py-2 text-xs font-medium text-brand">
            {purgeError}
          </p>
        )}
      </div>

      <ConfirmDialog
        open={purgeTarget !== null}
        title="Delete this record forever?"
        message={
          <>
            <span className="font-mono font-bold text-ink">{purgeTarget?.code}</span>
            {purgeTarget && (purgeTarget.entity === 'client' || purgeTarget.entity === 'project')
              ? ' and every record deleted with it'
              : ''}{' '}
            will be removed permanently. This cannot be undone — the audit trail keeps the
            history, but the record itself is gone.
          </>
        }
        confirmLabel="Delete forever"
        confirmPhrase="DELETE"
        busy={purge.isPending}
        error={purgeError}
        onConfirm={() => {
          if (purgeTarget) purge.mutate(purgeTarget)
        }}
        onCancel={() => {
          if (!purge.isPending) {
            purge.reset()
            setPurgeTarget(null)
          }
        }}
      />
    </div>
  )
}
