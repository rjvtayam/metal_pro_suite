/**
 * Quotation tab (workspace /projects/:id/quotation).
 *
 * Flow mirrors backend service: create draft R1 → edit items → issue (snapshot)
 * → accept (baseline + contract) / reject / expire → revise spawns R(n+1).
 * Money previews use exact bigint decimal math (shared/lib/money.ts) so what
 * you see matches what the server freezes at issue.
 */
import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useOutletContext } from 'react-router-dom'
import { ApiError } from '../../../shared/lib/api'
import { formatCurrency, formatDate } from '../../../shared/lib/formatters'
import { centsToString, lineCents, sumCents, vatOnTopCents } from '../../../shared/lib/money'
import { DataTable, type Column } from '../../../shared/ui/DataTable'
import { Badge, StatusBadge } from '../../../shared/ui/StatusBadge'
import { Button, Field, inputClass } from '../../../shared/ui/form-controls'
import {
  useAcceptQuotationApiV1QuotationsQuotationIdAcceptPost,
  useCreateQuotationApiV1QuotationsPost,
  useExpireQuotationApiV1QuotationsQuotationIdStatusPatch,
  useGetQuotationApiV1QuotationsQuotationIdGet,
  useIssueQuotationApiV1QuotationsQuotationIdIssuePost,
  useListQuotationsApiV1QuotationsGet,
  useRejectQuotationApiV1QuotationsQuotationIdRejectPost,
  useReviseQuotationApiV1QuotationsQuotationIdRevisionsPost,
  useUpdateQuotationApiV1QuotationsQuotationIdPut,
} from '../../../shared/api/generated/endpoints'
import type {
  QuotationCreate,
  QuotationListOut,
  QuotationOut,
  QuotationUpdate,
} from '../../../shared/api/generated/model'
import { useAuth } from '../../auth/auth'
import { can } from '../../auth/permissions'
import type { Project } from '../ProjectWorkspacePage'

const TYPES = ['', 'original', 'variation'] as const
const STATUSES = ['', 'draft', 'sent', 'accepted', 'rejected', 'expired', 'superseded'] as const

function msg(err: unknown): string | null {
  if (err instanceof ApiError) return err.message
  if (err instanceof Error) return err.message
  return null
}

export function QuotationTab() {
  const { project } = useOutletContext<{ project: Project }>()
  const { user } = useAuth()
  const [typeFilter, setTypeFilter] = useState<string>('')
  const [statusFilter, setStatusFilter] = useState<string>('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // 'create' mounts a fresh editor; 'edit' mounts one keyed by the draft id.
  const [editor, setEditor] = useState<{ mode: 'create' } | { mode: 'edit'; id: string } | null>(
    null,
  )

  const canWrite = can(user?.role, 'quotation.write')

  const {
    data: listRes,
    isLoading,
    error: listError,
  } = useListQuotationsApiV1QuotationsGet(
    { project_id: project.id, type: typeFilter || undefined, status: statusFilter || undefined },
    { query: { queryKey: ['quotations', 'list', project.id, typeFilter, statusFilter] } },
  )
  const rows: QuotationListOut[] = listRes?.status === 200 ? listRes.data : []

  const { data: detailRes } = useGetQuotationApiV1QuotationsQuotationIdGet(selectedId ?? '', {
    query: {
      queryKey: ['quotations', 'detail', selectedId],
      enabled: Boolean(selectedId),
    },
  })
  // Error branches throw in the mutator, so a 200 envelope is the payload.
  const detail = detailRes?.status === 200 ? detailRes.data : undefined

  const editing = editor?.mode === 'edit' ? detail : null
  const baseline = rows.find((q) => q.is_approved_baseline)

  const columns: Column<QuotationListOut>[] = [
    {
      key: 'no',
      header: 'Quotation No.',
      render: (q) => (
        <span className="flex items-center gap-1.5 font-mono text-xs font-semibold">
          {q.quotation_no}
          {q.is_approved_baseline && (
            <Badge tone="green">baseline</Badge>
          )}
        </span>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      render: (q) => (
        <Badge tone={q.type === 'variation' ? 'purple' : 'blue'}>{q.type}</Badge>
      ),
    },
    { key: 'status', header: 'Status', render: (q) => <StatusBadge status={q.status} /> },
    {
      key: 'total',
      header: 'Total (incl. VAT)',
      className: 'text-right',
      render: (q) => <span className="font-medium">{formatCurrency(q.total_amount)}</span>,
    },
    { key: 'issued', header: 'Issued', render: (q) => formatDate(q.issue_date) },
    { key: 'valid', header: 'Valid until', render: (q) => formatDate(q.valid_until) },
  ]

  return (
    <div className="space-y-4">
      {/* Summary strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded border border-line bg-white p-3">
          <dt className="text-xs font-semibold uppercase tracking-wide text-steel">
            Contract amount
          </dt>
          <dd className="mt-1 text-sm font-medium text-ink">
            {formatCurrency(project.contract_amount)}
          </dd>
        </div>
        <div className="rounded border border-line bg-white p-3">
          <dt className="text-xs font-semibold uppercase tracking-wide text-steel">
            Approved baseline
          </dt>
          <dd className="mt-1 font-mono text-sm font-medium text-ink">
            {baseline ? baseline.quotation_no : '— none yet'}
          </dd>
        </div>
        <div className="rounded border border-line bg-white p-3">
          <dt className="text-xs font-semibold uppercase tracking-wide text-steel">
            Quotations
          </dt>
          <dd className="mt-1 text-sm font-medium text-ink">{rows.length}</dd>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {TYPES.map((t) => (
            <Chip key={t || 'all'} active={typeFilter === t} onClick={() => setTypeFilter(t)}>
              {t || 'all types'}
            </Chip>
          ))}
          <span className="mx-1 w-px bg-line" />
          {STATUSES.map((s) => (
            <Chip key={s || 'all'} active={statusFilter === s} onClick={() => setStatusFilter(s)}>
              {s || 'all statuses'}
            </Chip>
          ))}
        </div>
        {canWrite && !editor && (
          <Button onClick={() => setEditor({ mode: 'create' })}>+ New quotation</Button>
        )}
      </div>

      {listError && <p className="text-sm text-brand">{msg(listError)}</p>}

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(q) => q.id}
        loading={isLoading}
        onRowClick={(q) => {
          setSelectedId(q.id)
          setEditor(null)
        }}
        emptyMessage="No quotations yet — create the first one."
      />

      {/* Editor (create/edit draft) */}
      {editor?.mode === 'create' && (
        <QuotationEditor
          key="new"
          project={project}
          initial={null}
          onCancel={() => setEditor(null)}
          onSaved={(id) => {
            setSelectedId(id)
            setEditor(null)
          }}
        />
      )}
      {editor?.mode === 'edit' && editing && editing.status === 'draft' && (
        <QuotationEditor
          key={editing.id}
          project={project}
          initial={editing}
          onCancel={() => setEditor(null)}
          onSaved={() => setEditor(null)}
        />
      )}

      {/* Detail */}
      {selectedId && detail && !editor && (
        <QuotationDetail
          quotation={detail}
          canWrite={canWrite}
          canIssue={can(user?.role, 'quotation.issue')}
          onEdit={() => setEditor({ mode: 'edit', id: detail.id })}
          onSelect={setSelectedId}
        />
      )}
    </div>
  )
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-xs font-medium capitalize transition ${
        active
          ? 'border-brand bg-brand text-white'
          : 'border-line bg-white text-steel hover:border-brand hover:text-brand'
      }`}
    >
      {children}
    </button>
  )
}

/* ------------------------------------------------------------------ detail */

function QuotationDetail({
  quotation,
  canWrite,
  canIssue,
  onEdit,
  onSelect,
}: {
  quotation: QuotationOut
  canWrite: boolean
  canIssue: boolean
  onEdit: () => void
  onSelect: (id: string) => void
}) {
  const { project } = useOutletContext<{ project: Project }>()
  const queryClient = useQueryClient()
  const items = quotation.items ?? []
  const id = quotation.id
  const idInvalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['quotations'] })
    void queryClient.invalidateQueries({ queryKey: ['project', project.id] })
  }

  const issue = useIssueQuotationApiV1QuotationsQuotationIdIssuePost({
    mutation: { onSuccess: idInvalidate },
  })
  const accept = useAcceptQuotationApiV1QuotationsQuotationIdAcceptPost({
    mutation: { onSuccess: idInvalidate },
  })
  const reject = useRejectQuotationApiV1QuotationsQuotationIdRejectPost({
    mutation: { onSuccess: idInvalidate },
  })
  const expire = useExpireQuotationApiV1QuotationsQuotationIdStatusPatch({
    mutation: { onSuccess: idInvalidate },
  })
  const revise = useReviseQuotationApiV1QuotationsQuotationIdRevisionsPost({
    mutation: {
      onSuccess: (r) => {
        if (r.status !== 201) return
        idInvalidate()
        onSelect(r.data.id)
      },
    },
  })
  const actions = [issue, accept, reject, expire, revise]
  const pending = actions.some((a) => a.isPending)
  const failure = actions.map((a) => msg(a.error)).find((m) => m) ?? null

  const rows = items.map((i) => ({
    id: i.id,
    line_no: i.line_no,
    description: i.description,
    qty: i.qty,
    unit: i.unit,
    unit_price: i.unit_price,
    amount: i.amount,
    weight_percent: i.weight_percent,
    category: i.category,
  }))

  return (
    <div className="rounded border border-line bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-mono text-base font-semibold text-ink">{quotation.quotation_no}</h2>
            <StatusBadge status={quotation.status} />
            <Badge tone={quotation.type === 'variation' ? 'purple' : 'blue'}>
              {quotation.type}
            </Badge>
            {quotation.is_approved_baseline && <Badge tone="green">approved baseline</Badge>}
          </div>
          <p className="mt-1 text-xs text-steel">
            Client snapshot: {quotation.client_name_snapshot ?? '— (set at issue)'} · Issued{' '}
            {formatDate(quotation.issue_date)} · Valid until {formatDate(quotation.valid_until)}
            {quotation.po_number ? ` · PO ${quotation.po_number}` : ''}
          </p>
        </div>
        <div className="text-right text-sm">
          <div className="text-steel">Subtotal {formatCurrency(quotation.subtotal)}</div>
          <div className="text-steel">VAT (12%) {formatCurrency(quotation.vat_amount)}</div>
          <div className="font-semibold text-ink">Total {formatCurrency(quotation.total_amount)}</div>
        </div>
      </div>

      {quotation.notes && <p className="mt-2 text-sm text-steel">{quotation.notes}</p>}

      {/* Items */}
      <div className="mt-3 overflow-x-auto rounded border border-line">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-line bg-label">
              {['#', 'Description', 'Qty', 'Unit', 'Unit price', 'Amount', 'Wt %', 'Category'].map(
                (h) => (
                  <th
                    key={h}
                    className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-steel"
                  >
                    {h}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((i) => (
              <tr key={i.id} className="border-b border-line/60 last:border-0">
                <td className="px-3 py-1.5 text-steel">{i.line_no}</td>
                <td className="px-3 py-1.5">{i.description}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{i.qty}</td>
                <td className="px-3 py-1.5">{i.unit}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{i.unit_price}</td>
                <td className="px-3 py-1.5 text-right font-medium tabular-nums">
                  {formatCurrency(i.amount)}
                </td>
                <td className="px-3 py-1.5 text-right tabular-nums">
                  {i.weight_percent ?? '—'}
                </td>
                <td className="px-3 py-1.5 text-steel">{i.category ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Actions gated by status (backend state machine) + RBAC */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {quotation.status === 'draft' && (
          <>
            {canWrite && (
              <Button variant="secondary" onClick={onEdit} disabled={pending}>
                Edit items
              </Button>
            )}
            {canIssue && (
              <Button
                onClick={() => issue.mutate({ quotationId: id })}
                disabled={pending || items.length === 0}
              >
                {issue.isPending ? 'Issuing…' : 'Issue (send)'}
              </Button>
            )}
          </>
        )}
        {quotation.status === 'sent' && (
          <>
            {canWrite && (
              <Button
                onClick={() => {
                  const what =
                    quotation.type === 'original'
                      ? `becomes the approved baseline and sets the contract amount to ${formatCurrency(quotation.total_amount)}`
                      : `adds ${formatCurrency(quotation.total_amount)} to the project contract amount`
                  if (window.confirm(`Accept ${quotation.quotation_no}? It ${what}.`)) {
                    accept.mutate({ quotationId: id })
                  }
                }}
                disabled={pending}
              >
                Accept
              </Button>
            )}
            {canWrite && (
              <Button
                variant="danger"
                onClick={() => {
                  if (window.confirm(`Reject ${quotation.quotation_no}?`)) {
                    reject.mutate({ quotationId: id })
                  }
                }}
                disabled={pending}
              >
                Reject
              </Button>
            )}
            {canWrite && (
              <Button
                variant="secondary"
                onClick={() => {
                  if (window.confirm(`Mark ${quotation.quotation_no} as expired?`)) {
                    expire.mutate({ quotationId: id, data: { status: 'expired' } })
                  }
                }}
                disabled={pending}
              >
                Expire
              </Button>
            )}
          </>
        )}
        {canWrite && quotation.status !== 'superseded' && (
          <Button
            variant="secondary"
            onClick={() => {
              if (
                window.confirm(
                  `Create revision ${quotation.quotation_no.replace(/-R\d+$/, '')}-R${
                    quotation.revision_number + 1
                  } as a new draft?`,
                )
              ) {
                revise.mutate({ quotationId: id })
              }
            }}
            disabled={pending}
            title="Spawn the next revision as a fresh draft"
          >
            Revise → R{quotation.revision_number + 1}
          </Button>
        )}
        {pending && <span className="text-xs text-steel">Working…</span>}
        {failure && <span className="text-xs text-brand">{failure}</span>}
      </div>
      <p className="mt-2 text-xs text-steel">
        Project {project.project_code} — accepting an original sets the contract amount; a
        variation adds to it.
      </p>
    </div>
  )
}

/* ------------------------------------------------------------------ editor */

interface ItemRow {
  description: string
  qty: string
  unit: string
  unit_price: string
  weight_percent: string
  category: string
}

function emptyRow(): ItemRow {
  return { description: '', qty: '1', unit: 'pcs', unit_price: '0', weight_percent: '', category: '' }
}

function toItems(rows: ItemRow[]) {
  return rows.map((r, i) => ({
    line_no: i + 1,
    description: r.description.trim(),
    qty: r.qty.trim(),
    unit: r.unit.trim() || 'pcs',
    unit_price: r.unit_price.trim(),
    weight_percent: r.weight_percent.trim() === '' ? null : r.weight_percent.trim(),
    category: r.category.trim() || null,
  }))
}

function rowsValid(rows: ItemRow[]): boolean {
  if (rows.length === 0) return false
  return rows.every((r) => {
    if (!r.description.trim()) return false
    if (lineCents(r.qty, r.unit_price) === null) return false
    if (r.weight_percent.trim()) {
      const w = Number(r.weight_percent)
      if (!Number.isFinite(w) || w < 0 || w > 100) return false
    }
    return true
  })
}

function QuotationEditor({
  project,
  initial,
  onCancel,
  onSaved,
}: {
  project: Project
  initial: QuotationOut | null
  onCancel: () => void
  onSaved: (id: string) => void
}) {
  const queryClient = useQueryClient()
  const [type, setType] = useState<'original' | 'variation'>('original')
  const [poNumber, setPoNumber] = useState(initial?.po_number ?? project.po_number ?? '')
  const [validUntil, setValidUntil] = useState(initial?.valid_until ?? '')
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [rows, setRows] = useState<ItemRow[]>(() =>
    initial?.items?.length
      ? initial.items.map((i) => ({
          description: i.description,
          qty: i.qty,
          unit: i.unit,
          unit_price: i.unit_price,
          weight_percent: i.weight_percent ?? '',
          category: i.category ?? '',
        }))
      : [emptyRow()],
  )

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['quotations'] })
    void queryClient.invalidateQueries({ queryKey: ['project', project.id] })
  }
  const create = useCreateQuotationApiV1QuotationsPost({
    mutation: {
      onSuccess: (r) => {
        refresh()
        if (r.status === 201) onSaved(r.data.id)
      },
    },
  })
  const update = useUpdateQuotationApiV1QuotationsQuotationIdPut({
    mutation: {
      onSuccess: () => {
        refresh()
        onSaved(initial?.id ?? '')
      },
    },
  })

  const lineCentsList = rows.map((r) => lineCents(r.qty, r.unit_price))
  const subtotal = sumCents(lineCentsList)
  const vat = subtotal !== null ? vatOnTopCents(subtotal) : null
  const total = subtotal !== null && vat !== null ? subtotal + vat : null
  const valid = rowsValid(rows)
  const busy = create.isPending || update.isPending
  const error = msg(create.error) ?? msg(update.error)

  const updateRow = (idx: number, patch: Partial<ItemRow>) =>
    setRows((rs) => rs.map((r, i) => (i === idx ? { ...r, ...patch } : r)))
  const removeRow = (idx: number) => setRows((rs) => rs.filter((_, i) => i !== idx))

  const submit = () => {
    if (!valid || busy) return
    const items = toItems(rows)
    if (!initial) {
      const payload: QuotationCreate = {
        project_id: project.id,
        type,
        po_number: poNumber.trim() || null,
        valid_until: validUntil || null,
        notes: notes.trim() || null,
        items,
      }
      create.mutate({ data: payload })
    } else {
      const payload: QuotationUpdate = {
        po_number: poNumber.trim() || null,
        valid_until: validUntil || null,
        notes: notes.trim() || null,
        items,
      }
      update.mutate({ quotationId: initial.id, data: payload })
    }
  }

  return (
    <div className="rounded border border-brand/30 bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">
          {initial ? `Edit ${initial.quotation_no}` : 'New quotation'}
        </h2>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!valid || busy}>
            {busy ? 'Saving…' : initial ? 'Save changes' : 'Create draft'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
        {!initial && (
          <Field label="Type" required>
            <select
              className={inputClass}
              value={type}
              onChange={(e) => setType(e.target.value as 'original' | 'variation')}
            >
              <option value="original">Original</option>
              <option value="variation">Variation (adds to contract)</option>
            </select>
          </Field>
        )}
        <Field label="PO Number">
          <input
            className={inputClass}
            value={poNumber}
            onChange={(e) => setPoNumber(e.target.value)}
            placeholder="Reference PO No."
          />
        </Field>
        <Field label="Valid until">
          <input
            type="date"
            className={inputClass}
            value={validUntil}
            onChange={(e) => setValidUntil(e.target.value)}
          />
        </Field>
        <Field label="Notes">
          <input
            className={inputClass}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional notes"
          />
        </Field>
      </div>

      {/* Items */}
      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-ink">Line items</h3>
          <Button variant="secondary" onClick={() => setRows((rs) => [...rs, emptyRow()])}>
            + Add line
          </Button>
        </div>
        <div className="overflow-x-auto rounded border border-line">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-line bg-label">
                {['#', 'Description', 'Qty', 'Unit', 'Unit price', 'Amount', 'Wt %', 'Category', ''].map(
                  (h) => (
                    <th
                      key={h}
                      className="px-2 py-2 text-left text-xs font-semibold uppercase tracking-wide text-steel"
                    >
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, idx) => (
                <tr key={idx} className="border-b border-line/60 last:border-0">
                  <td className="w-8 px-2 py-1.5 text-steel">{idx + 1}</td>
                  <td className="min-w-[240px] px-2 py-1.5">
                    <input
                      className={inputClass}
                      value={row.description}
                      placeholder="Scope / item description"
                      onChange={(e) => updateRow(idx, { description: e.target.value })}
                    />
                  </td>
                  <td className="w-24 px-2 py-1.5">
                    <input
                      className={`${inputClass} text-right tabular-nums`}
                      value={row.qty}
                      onChange={(e) => updateRow(idx, { qty: e.target.value })}
                    />
                  </td>
                  <td className="w-20 px-2 py-1.5">
                    <input
                      className={inputClass}
                      value={row.unit}
                      onChange={(e) => updateRow(idx, { unit: e.target.value })}
                    />
                  </td>
                  <td className="w-28 px-2 py-1.5">
                    <input
                      className={`${inputClass} text-right tabular-nums`}
                      value={row.unit_price}
                      onChange={(e) => updateRow(idx, { unit_price: e.target.value })}
                    />
                  </td>
                  <td className="w-32 px-2 py-1.5 text-right font-medium tabular-nums">
                    {lineCentsList[idx] !== null
                      ? formatCurrency(centsToString(lineCentsList[idx] as bigint))
                      : '—'}
                  </td>
                  <td className="w-20 px-2 py-1.5">
                    <input
                      className={`${inputClass} text-right tabular-nums`}
                      value={row.weight_percent}
                      placeholder="0"
                      onChange={(e) => updateRow(idx, { weight_percent: e.target.value })}
                    />
                  </td>
                  <td className="w-32 px-2 py-1.5">
                    <input
                      className={inputClass}
                      value={row.category}
                      placeholder="e.g. Materials"
                      onChange={(e) => updateRow(idx, { category: e.target.value })}
                    />
                  </td>
                  <td className="w-10 px-2 py-1.5">
                    <button
                      type="button"
                      onClick={() => removeRow(idx)}
                      disabled={rows.length === 1}
                      className="rounded border border-brand/40 px-2 text-brand hover:bg-brand-light disabled:opacity-30"
                      title="Remove line"
                    >
                      ×
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-label/60">
                <td colSpan={5} className="px-3 py-2 text-right text-xs font-semibold uppercase text-steel">
                  Subtotal
                </td>
                <td className="px-3 py-2 text-right font-medium tabular-nums">
                  {subtotal !== null ? formatCurrency(centsToString(subtotal)) : '—'}
                </td>
                <td colSpan={3} />
              </tr>
              <tr className="bg-label/60">
                <td colSpan={5} className="px-3 py-2 text-right text-xs font-semibold uppercase text-steel">
                  VAT (12%)
                </td>
                <td className="px-3 py-2 text-right font-medium tabular-nums">
                  {vat !== null ? formatCurrency(centsToString(vat)) : '—'}
                </td>
                <td colSpan={3} />
              </tr>
              <tr className="bg-label/60">
                <td colSpan={5} className="px-3 py-2 text-right text-xs font-semibold uppercase text-ink">
                  Total
                </td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums text-ink">
                  {total !== null ? formatCurrency(centsToString(total)) : '—'}
                </td>
                <td colSpan={3} />
              </tr>
            </tfoot>
          </table>
        </div>
        {!valid && (
          <p className="mt-1 text-xs text-steel">
            Every line needs a description, a qty greater than 0, and a valid unit price.
          </p>
        )}
      </div>

      {error && <p className="mt-3 text-sm text-brand">{error}</p>}
    </div>
  )
}
