/**
 * BOM tab (workspace /projects/:id/bom).
 *
 * Versioned Bill of Materials per (project, bom_type) pair: v1, v2 … allocated
 * by the server (max(version)+1 scoped to the pair — never MAX(id)). Lifecycle
 * mirrors the backend: draft is editable (full item replacement via PUT),
 * release makes it the active BOM and auto-supersedes the previous released
 * one of the same pair, superseded is terminal. Only drafts may enter the bin
 * (soft delete, restorable — docs/SOFT_DELETE_PLAN.md D1).
 *
 * Money: every line amount = qty × unit_price HALF_UP 2dp, computed by the
 * server (Decimal only). The editor previews with bigint exact math
 * (lineCents/sumCents from shared/lib/money) so on-screen totals always match
 * what the API will persist.
 *
 * UI: dashboard-style stat tiles + a tech-card register (counted mono filter
 * chips) + sortable DataTable (client-side, opt-in per column via sortValue).
 */
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useOutletContext } from 'react-router-dom'
import { ApiError } from '../../../shared/lib/api'
import { formatDate, formatCurrency } from '../../../shared/lib/formatters'
import { centsToString, lineCents, parseDec, sumCents } from '../../../shared/lib/money'
import { ConfirmDialog } from '../../../shared/ui/ConfirmDialog'
import { DataTable, type Column } from '../../../shared/ui/DataTable'
import { Chip, FilterChip, Icon, PanelHead, StatTile } from '../../../shared/ui/Panel'
import { StatusBadge } from '../../../shared/ui/StatusBadge'
import { Button, Field, inputClass } from '../../../shared/ui/form-controls'
import {
  useChangeBomStatusApiV1BomsBomIdStatusPatch,
  useCreateBomApiV1BomsPost,
  useDeleteBomApiV1BomsBomIdDelete,
  useGetBomApiV1BomsBomIdGet,
  useListBomsApiV1BomsGet,
  useReplaceBomItemsApiV1BomsBomIdItemsPut,
} from '../../../shared/api/generated/endpoints'
import type {
  BomCreate,
  BomItemIn,
  BomItemOut,
  BomOut,
} from '../../../shared/api/generated/model'
import { useAuth } from '../../auth/auth'
import { can } from '../../auth/permissions'
import type { Project } from '../ProjectWorkspacePage'

const STATUSES = ['', 'draft', 'released', 'superseded'] as const
const TYPES = ['', 'estimating', 'fabrication'] as const

/** Clipboard-with-lines — the BOM register mark. */
const ICON_BOM = (
  <>
    <path d="M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1Z" />
    <path d="M8 6H6a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1h-2" />
    <path d="M9 11h6M9 15h4" />
  </>
)

function msg(err: unknown): string | null {
  if (err instanceof ApiError) return err.message
  if (err instanceof Error) return err.message
  return null
}

/** Server amount string ("10000.00") -> integer cents for exact summing. */
function amountCents(s: string): bigint | null {
  const d = parseDec(s)
  if (!d || d.scale > 2) return null // persisted amounts are always 2dp
  return d.n * 10n ** BigInt(2 - d.scale)
}

/** Numeric cell value for sorting — non-numeric strings sink to the bottom. */
function num(s: string): number | null {
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

interface ItemDraft {
  key: string
  item_code: string
  description: string
  qty: string
  unit: string
  unit_price: string
  phase: string
}

let uid = 0
const nextKey = () => `i${++uid}`

const emptyRow = (): ItemDraft => ({
  key: nextKey(),
  item_code: '',
  description: '',
  qty: '1',
  unit: 'pcs',
  unit_price: '0.00',
  phase: '',
})

const rowFrom = (it: BomItemOut): ItemDraft => ({
  key: nextKey(),
  item_code: it.item_code ?? '',
  description: it.description,
  qty: it.qty,
  unit: it.unit,
  unit_price: it.unit_price,
  phase: it.phase ?? '',
})

function toPayload(rows: ItemDraft[]): BomItemIn[] {
  return rows.map((r, i) => ({
    description: r.description.trim(),
    qty: r.qty.trim() || '1',
    unit: r.unit.trim() || 'pcs',
    unit_price: r.unit_price.trim() || '0.00',
    item_code: r.item_code.trim() || null,
    phase: r.phase.trim() || null,
    line_no: i + 1,
  }))
}

function rowsValid(rows: ItemDraft[]): boolean {
  return (
    rows.length > 0 &&
    rows.every(
      (r) => r.description.trim().length > 0 && lineCents(r.qty, r.unit_price) !== null,
    )
  )
}

export function BomTab() {
  const { project } = useOutletContext<{ project: Project }>()
  const { user } = useAuth()
  const [statusFilter, setStatusFilter] = useState<string>('')
  const [typeFilter, setTypeFilter] = useState<string>('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState(false)

  const canWrite = can(user?.role, 'bom.write')

  const { data: listRes, isLoading, error: listError } = useListBomsApiV1BomsGet(
    { project_id: project.id, limit: 500 },
    { query: { queryKey: ['boms', 'tab', project.id] } },
  )
  const allRows: BomOut[] = listRes?.status === 200 ? listRes.data : []

  /* both filters run client-side so every chip keeps an accurate count */
  const rows = allRows.filter(
    (b) =>
      (!statusFilter || b.status === statusFilter) &&
      (!typeFilter || b.bom_type === typeFilter),
  )
  const statusCounts = new Map<string, number>()
  const typeCounts = new Map<string, number>()
  for (const b of allRows) {
    if (!typeFilter || b.bom_type === typeFilter) {
      statusCounts.set(b.status, (statusCounts.get(b.status) ?? 0) + 1)
    }
    if (!statusFilter || b.status === statusFilter) {
      typeCounts.set(b.bom_type, (typeCounts.get(b.bom_type) ?? 0) + 1)
    }
  }
  const count = (m: Map<string, number>, k: string) => m.get(k) ?? 0

  const { data: detailRes } = useGetBomApiV1BomsBomIdGet(selectedId ?? '', {
    query: {
      queryKey: ['bom', selectedId],
      enabled: Boolean(selectedId),
    },
  })
  const detail = detailRes?.status === 200 ? detailRes.data : undefined

  const columns: Column<BomOut>[] = [
    {
      key: 'version',
      header: 'Version',
      sortValue: (b) => b.version,
      render: (b) => <span className="font-mono text-xs font-semibold">v{b.version}</span>,
    },
    {
      key: 'type',
      header: 'Type',
      sortValue: (b) => b.bom_type,
      render: (b) => (
        <span className="rounded-full bg-label px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-steel">
          {b.bom_type}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (b) => b.status,
      render: (b) => <StatusBadge status={b.status} />,
    },
    {
      key: 'created',
      header: 'Created',
      sortValue: (b) => b.created_at,
      render: (b) => <span className="text-steel">{formatDate(b.created_at)}</span>,
    },
    {
      key: 'notes',
      header: 'Notes',
      render: (b) => (
        <span className="block max-w-[280px] truncate text-steel" title={b.notes ?? ''}>
          {b.notes || '—'}
        </span>
      ),
    },
  ]

  return (
    <div className="space-y-4">
      {/* Summary tiles */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="BOMs"
          value={allRows.length}
          tone="red"
          delay={1}
          loading={isLoading}
        />
        <StatTile
          label="Drafts"
          value={allRows.filter((b) => b.status === 'draft').length}
          tone="amber"
          delay={2}
          loading={isLoading}
        />
        <StatTile
          label="Released"
          value={allRows.filter((b) => b.status === 'released').length}
          tone="green"
          delay={3}
          loading={isLoading}
        />
        <StatTile
          label="Superseded"
          value={allRows.filter((b) => b.status === 'superseded').length}
          tone="steel"
          delay={4}
          loading={isLoading}
        />
      </div>

      {/* Create form */}
      {creating && canWrite && (
        <CreateForm
          project={project}
          onCancel={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false)
            setSelectedId(id)
            setEditing(false)
          }}
        />
      )}

      {/* Register */}
      <div className="tech-card anim-fade-up delay-3 rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
        <PanelHead
          icon={ICON_BOM}
          title="BOM register"
          right={
            <div className="flex flex-wrap items-center gap-2">
              {canWrite && !creating && (
                <Button onClick={() => setCreating(true)}>+ New BOM</Button>
              )}
              <Chip>
                {rows.length} of {allRows.length} shown
              </Chip>
            </div>
          }
        />

        <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
          {STATUSES.map((s) => (
            <FilterChip
              key={s || 'all'}
              active={statusFilter === s}
              count={s ? count(statusCounts, s) : allRows.length}
              onClick={() => setStatusFilter(s)}
            >
              {s || 'all'}
            </FilterChip>
          ))}
          <span className="mx-1 h-5 w-px bg-line" aria-hidden />
          {TYPES.map((t) => (
            <FilterChip
              key={t || 'both'}
              active={typeFilter === t}
              count={t ? count(typeCounts, t) : allRows.length}
              onClick={() => setTypeFilter(t)}
            >
              {t || 'both types'}
            </FilterChip>
          ))}
        </div>

        <div className="mt-3.5">
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(b) => b.id}
            loading={isLoading}
            error={listError}
            defaultSort={{ key: 'created', dir: 'desc' }}
            onRowClick={(b) => {
              setSelectedId(b.id)
              setEditing(false)
              setCreating(false)
            }}
            emptyMessage={
              statusFilter || typeFilter
                ? 'No BOMs match the current filters.'
                : 'No BOMs for this project yet.'
            }
          />
        </div>
      </div>

      {detail && (
        <BomDetail
          key={detail.id}
          bom={detail}
          editing={editing}
          onEditingChange={setEditing}
          onBinned={() => {
            setSelectedId(null)
            setEditing(false)
          }}
          canWrite={canWrite}
        />
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ create */

function CreateForm({
  project,
  onCancel,
  onCreated,
}: {
  project: Project
  onCancel: () => void
  onCreated: (id: string) => void
}) {
  const queryClient = useQueryClient()
  const [bomType, setBomType] = useState<'estimating' | 'fabrication'>('estimating')
  const [notes, setNotes] = useState('')
  const [rows, setRows] = useState<ItemDraft[]>(() => [emptyRow()])

  const create = useCreateBomApiV1BomsPost({
    mutation: {
      onSuccess: (r) => {
        if (r.status !== 201) return
        void queryClient.invalidateQueries({ queryKey: ['boms'] })
        onCreated(r.data.id)
      },
    },
  })

  const valid = rowsValid(rows)
  const error = msg(create.error)

  const submit = () => {
    if (!valid || create.isPending) return
    const payload: BomCreate = {
      project_id: project.id,
      bom_type: bomType,
      notes: notes.trim() || null,
      items: toPayload(rows),
    }
    create.mutate({ data: payload })
  }

  return (
    <div className="anim-fade-up rounded-xl border border-dashed border-brand/40 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-light text-brand">
            <Icon d={ICON_BOM} />
          </span>
          <h3 className="text-[13px] font-bold uppercase tracking-wider text-ink">
            New bill of materials
          </h3>
        </span>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={create.isPending}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!valid || create.isPending}>
            {create.isPending ? 'Creating…' : 'Create draft'}
          </Button>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        <Field label="BOM type" required>
          <select
            className={inputClass}
            value={bomType}
            onChange={(e) => setBomType(e.target.value as 'estimating' | 'fabrication')}
          >
            <option value="estimating">estimating</option>
            <option value="fabrication">fabrication</option>
          </select>
        </Field>
        <Field label="Notes">
          <input
            className={inputClass}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional — e.g. basis of estimate"
          />
        </Field>
      </div>

      <div className="mt-2">
        <ItemsEditor rows={rows} onChange={setRows} />
      </div>

      {error && <p className="mt-3 text-sm text-brand">{error}</p>}
      <p className="mt-3 text-xs text-steel">
        Each version is numbered per project + type (v1, v2 …). Line amounts are recomputed by the
        server as qty × unit price (HALF_UP, 2 dp).
      </p>
    </div>
  )
}

/* ------------------------------------------------------------------ detail */

function BomDetail({
  bom,
  editing,
  onEditingChange,
  onBinned,
  canWrite,
}: {
  bom: BomOut
  editing: boolean
  onEditingChange: (v: boolean) => void
  onBinned: () => void
  canWrite: boolean
}) {
  const queryClient = useQueryClient()
  const [failure, setFailure] = useState<string | null>(null)
  const [confirmingBin, setConfirmingBin] = useState(false)

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['boms'] })
    void queryClient.invalidateQueries({ queryKey: ['bom', bom.id] })
  }

  const change = useChangeBomStatusApiV1BomsBomIdStatusPatch({
    mutation: {
      onSuccess: (r) => {
        if (r.status === 200) {
          setFailure(null)
          refresh()
        }
      },
      onError: (e) => setFailure(msg(e)),
    },
  })
  const replace = useReplaceBomItemsApiV1BomsBomIdItemsPut({
    mutation: {
      onSuccess: (r) => {
        if (r.status === 200) {
          setFailure(null)
          onEditingChange(false)
          refresh()
        }
      },
      onError: (e) => setFailure(msg(e)),
    },
  })
  // Move to bin (soft delete) — drafts only; released/superseded versions are
  // the fabrication record and stay locked (docs/SOFT_DELETE_PLAN.md D1).
  const bin = useDeleteBomApiV1BomsBomIdDelete({
    mutation: {
      onSuccess: (r) => {
        if (r.status !== 204) return
        void queryClient.invalidateQueries({ queryKey: ['boms'] })
        void queryClient.invalidateQueries({ queryKey: ['bin'] })
        onBinned()
      },
    },
  })
  const pending = change.isPending || replace.isPending || bin.isPending

  const isDraft = bom.status === 'draft'
  const isReleased = bom.status === 'released'

  const items = bom.items ?? []
  const totalCents = sumCents(items.map((it) => amountCents(it.amount)))

  const release = () => {
    const ok = window.confirm(
      `Release BOM v${bom.version} (${bom.bom_type})? It becomes the active BOM — any other released BOM for this project/type is superseded automatically.`,
    )
    if (ok) change.mutate({ bomId: bom.id, data: { status: 'released' } })
  }
  const supersede = () => {
    const ok = window.confirm(
      `Supersede BOM v${bom.version} (${bom.bom_type})? It stays on record but is no longer active. This cannot be undone.`,
    )
    if (ok) change.mutate({ bomId: bom.id, data: { status: 'superseded' } })
  }

  return (
    <div className="tech-card anim-fade-up rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-label text-steel transition group-hover:bg-brand-light group-hover:text-brand">
            <Icon d={ICON_BOM} />
          </span>
          <span className="flex flex-wrap items-center gap-2">
            <h2 className="font-mono text-sm font-bold tracking-wide text-ink">
              BOM v{bom.version}
            </h2>
            <span className="rounded-full bg-label px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-steel">
              {bom.bom_type}
            </span>
            <StatusBadge status={bom.status} />
          </span>
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {isDraft && canWrite && !editing && (
            <Button variant="secondary" onClick={() => onEditingChange(true)} disabled={pending}>
              Edit items
            </Button>
          )}
          {isDraft && canWrite && !editing && (
            <Button onClick={release} disabled={pending}>
              Release
            </Button>
          )}
          {(isDraft || isReleased) && canWrite && (
            <Button variant="danger" onClick={supersede} disabled={pending}>
              Supersede
            </Button>
          )}
          {isDraft && canWrite && !editing && (
            <Button
              variant="danger"
              onClick={() => setConfirmingBin(true)}
              disabled={pending}
              title="Move to bin — restorable at any time"
            >
              Move to bin
            </Button>
          )}
        </div>
      </div>

      <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-steel">
        <span className="max-w-[46ch] truncate" title={bom.notes ?? ''}>
          {bom.notes || 'No notes.'}
        </span>
        <span aria-hidden>·</span>
        <span>Created {formatDate(bom.created_at)}</span>
        {items.length > 0 && (
          <>
            <span aria-hidden>·</span>
            <span>{items.length} line(s)</span>
          </>
        )}
        {totalCents !== null && (
          <>
            <span aria-hidden>·</span>
            <span className="font-semibold text-ink">
              Total {formatCurrency(centsToString(totalCents))}
            </span>
          </>
        )}
      </p>

      {failure && (
        <p className="mt-3 rounded-xl border border-brand/30 bg-brand-light px-3.5 py-2 text-xs text-brand">
          {failure}
        </p>
      )}

      {/* Body */}
      {editing && isDraft ? (
        <ItemsEditForm
          bom={bom}
          busy={replace.isPending}
          error={msg(replace.error)}
          onCancel={() => onEditingChange(false)}
          onSave={(itemsPayload) => replace.mutate({ bomId: bom.id, data: { items: itemsPayload } })}
        />
      ) : (
        <div className="mt-4">
          <ItemsTable items={items} />
          {totalCents !== null && (
            <div className="mt-3 flex items-center justify-end gap-3 rounded-xl border border-line/60 bg-label/60 px-4 py-2.5">
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-steel">
                Total
              </span>
              <span className="font-mono text-sm font-bold text-ink">
                {formatCurrency(centsToString(totalCents))}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Move to bin — soft delete; restorable from the Bin */}
      <ConfirmDialog
        open={confirmingBin}
        title={`Move BOM v${bom.version} (${bom.bom_type}) to the bin?`}
        message={
          <>
            The draft leaves the project but nothing is destroyed — it stays in the Bin with
            its audit record and can be restored at any time.
            <br />
            <br />
            Released and superseded versions are the fabrication record and cannot enter the
            bin. Only drafts may be binned.
          </>
        }
        confirmLabel="Move to bin"
        busy={bin.isPending}
        error={msg(bin.error)}
        onConfirm={() => bin.mutate({ bomId: bom.id })}
        onCancel={() => {
          setConfirmingBin(false)
          bin.reset()
        }}
      />
    </div>
  )
}

/* -------------------------------------------------------------- items table */

function ItemsTable({ items }: { items: BomItemOut[] }) {
  const columns: Column<BomItemOut>[] = [
    {
      key: 'line',
      header: '#',
      className: 'w-10',
      sortValue: (it) => it.line_no,
      render: (it) => <span className="text-steel">{it.line_no}</span>,
    },
    {
      key: 'code',
      header: 'Code',
      sortValue: (it) => it.item_code ?? '',
      render: (it) => <span className="font-mono text-xs">{it.item_code || '—'}</span>,
    },
    {
      key: 'desc',
      header: 'Description',
      sortValue: (it) => it.description,
      render: (it) => <span className="font-medium">{it.description}</span>,
    },
    {
      key: 'qty',
      header: 'Qty',
      className: 'text-right',
      sortValue: (it) => num(it.qty),
      render: (it) => <span className="font-mono">{it.qty}</span>,
    },
    {
      key: 'unit',
      header: 'Unit',
      sortValue: (it) => it.unit,
      render: (it) => <span className="text-steel">{it.unit}</span>,
    },
    {
      key: 'price',
      header: 'Unit price',
      className: 'text-right',
      sortValue: (it) => num(it.unit_price),
      render: (it) => <span className="font-mono">{formatCurrency(it.unit_price)}</span>,
    },
    {
      key: 'amount',
      header: 'Amount',
      className: 'text-right',
      sortValue: (it) => num(it.amount),
      render: (it) => (
        <span className="font-mono font-semibold">{formatCurrency(it.amount)}</span>
      ),
    },
    {
      key: 'phase',
      header: 'Phase',
      sortValue: (it) => it.phase ?? '',
      render: (it) => <span className="text-steel">{it.phase || '—'}</span>,
    },
  ]
  return (
    <DataTable
      columns={columns}
      rows={items}
      rowKey={(it) => it.id}
      defaultSort={{ key: 'line', dir: 'asc' }}
      emptyMessage="No line items."
    />
  )
}

/* ------------------------------------------------------------ items editor */

function ItemsEditor({
  rows,
  onChange,
}: {
  rows: ItemDraft[]
  onChange: (rows: ItemDraft[]) => void
}) {
  const set = (key: string, patch: Partial<ItemDraft>) =>
    onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  const linePreview = (r: ItemDraft) => {
    const c = lineCents(r.qty, r.unit_price)
    return c === null ? '—' : formatCurrency(centsToString(c))
  }
  const total = sumCents(rows.map((r) => lineCents(r.qty, r.unit_price)))

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h4 className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-steel">
          Line items
        </h4>
        <Button variant="secondary" onClick={() => onChange([...rows, emptyRow()])}>
          + Add line
        </Button>
      </div>
      <div className="space-y-3">
        {rows.map((row, idx) => (
          <div
            key={row.key}
            className="grid grid-cols-1 gap-3 rounded-xl border border-line/60 bg-label/40 p-3 lg:grid-cols-[90px_1fr_110px_90px_130px_110px_110px_36px]"
          >
            <Field label="Code">
              <input
                className={inputClass}
                value={row.item_code}
                onChange={(e) => set(row.key, { item_code: e.target.value })}
                placeholder="MAT-001"
              />
            </Field>
            <Field label={`Line ${idx + 1} — description`} required>
              <input
                className={inputClass}
                value={row.description}
                onChange={(e) => set(row.key, { description: e.target.value })}
                placeholder="What is this line?"
              />
            </Field>
            <Field label="Qty" required>
              <input
                className={inputClass}
                value={row.qty}
                onChange={(e) => set(row.key, { qty: e.target.value })}
                inputMode="decimal"
              />
            </Field>
            <Field label="Unit">
              <input
                className={inputClass}
                value={row.unit}
                onChange={(e) => set(row.key, { unit: e.target.value })}
              />
            </Field>
            <Field label="Unit price" required>
              <input
                className={inputClass}
                value={row.unit_price}
                onChange={(e) => set(row.key, { unit_price: e.target.value })}
                inputMode="decimal"
              />
            </Field>
            <Field label="Phase">
              <input
                className={inputClass}
                value={row.phase}
                onChange={(e) => set(row.key, { phase: e.target.value })}
                placeholder="Fabrication"
              />
            </Field>
            <Field label="Amount">
              <span className="flex h-9 items-center font-mono text-sm font-semibold text-ink">
                {linePreview(row)}
              </span>
            </Field>
            <div className="flex items-end justify-center pb-1">
              <button
                onClick={() => onChange(rows.filter((r) => r.key !== row.key))}
                disabled={rows.length === 1}
                className="rounded border border-brand/40 px-2 py-1 text-brand hover:bg-brand-light disabled:opacity-30"
                title="Remove line"
              >
                ×
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-end text-sm font-semibold text-ink">
        Preview total:{' '}
        {total === null ? '—' : formatCurrency(centsToString(total))}
      </div>
    </div>
  )
}

function ItemsEditForm({
  bom,
  busy,
  error,
  onCancel,
  onSave,
}: {
  bom: BomOut
  busy: boolean
  error: string | null
  onCancel: () => void
  onSave: (items: BomItemIn[]) => void
}) {
  const [rows, setRows] = useState<ItemDraft[]>(() => {
    const existing = (bom.items ?? []).map(rowFrom)
    return existing.length > 0 ? existing : [emptyRow()]
  })

  const valid = rowsValid(rows)

  return (
    <div className="mt-4 space-y-4 rounded-xl border border-dashed border-line/70 bg-label/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">
          Edit items — BOM v{bom.version} (draft only, full replacement)
        </h3>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => onSave(toPayload(rows))} disabled={!valid || busy}>
            {busy ? 'Saving…' : 'Save items'}
          </Button>
        </div>
      </div>

      <ItemsEditor rows={rows} onChange={setRows} />

      {error && <p className="text-sm text-brand">{error}</p>}
      <p className="text-xs text-steel">
        Released BOMs are locked — only drafts can be edited. The server recomputes every line
        amount (qty × unit price, HALF_UP 2 dp).
      </p>
    </div>
  )
}
