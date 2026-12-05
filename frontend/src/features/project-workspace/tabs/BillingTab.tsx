/**
 * Billing tab (workspace /projects/:id/billing).
 *
 * Unified progress/final billing (spec §3.6, sample 3). Flow mirrors backend:
 * create draft (PB-2026-0001-01) → draft edits (header PATCH + THIS PERIOD
 * PUT) → issue (freezes prev/todate + totals, guards overbilling) → approve →
 * payments → PDF (19-column matrix form).
 *
 * CONTRACT/PREVIOUS/TODATE columns are server-owned snapshots; only the THIS
 * PERIOD columns are editable while draft.
 */
import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useOutletContext } from 'react-router-dom'
import { api, ApiError } from '../../../shared/lib/api'
import { formatCurrency, formatDate } from '../../../shared/lib/formatters'
import { DataTable, type Column } from '../../../shared/ui/DataTable'
import { Badge, StatusBadge } from '../../../shared/ui/StatusBadge'
import { Button, Field, inputClass } from '../../../shared/ui/form-controls'
import {
  useApproveBillingApiV1BillingsBillingIdApprovePost,
  useCreateBillingApiV1BillingsPost,
  useGetBillingApiV1BillingsBillingIdGet,
  useIssueBillingApiV1BillingsBillingIdIssuePost,
  useListBillingsApiV1BillingsGet,
  useRecordPaymentApiV1BillingsBillingIdPaymentsPost,
  useUpdateHeaderApiV1BillingsBillingIdPatch,
  useUpdateItemsApiV1BillingsBillingIdItemsPut,
  useVoidBillingApiV1BillingsBillingIdVoidPost,
} from '../../../shared/api/generated/endpoints'
import type {
  BillingCreate,
  BillingItemIn,
  BillingOut,
  BillingHeaderUpdate,
  PaymentCreate,
} from '../../../shared/api/generated/model'
import { useAuth } from '../../auth/auth'
import { can } from '../../auth/permissions'
import type { Project } from '../ProjectWorkspacePage'

const TYPES = ['', 'downpayment', 'progress', 'final', 'retention_release'] as const
const STATUSES = ['', 'draft', 'issued', 'approved', 'void'] as const
const METHODS = ['bank_transfer', 'cash', 'check', 'ewallet'] as const
/** Types whose totals depend on prior billings (percentage + prev/todate). */
const PRIOR_TYPES = ['progress', 'final']
const TODAY = () => new Date().toISOString().slice(0, 10)

function msg(err: unknown): string | null {
  if (err instanceof ApiError) return err.message
  if (err instanceof Error) return err.message
  return null
}

export function BillingTab() {
  const { project } = useOutletContext<{ project: Project }>()
  const { user } = useAuth()
  const [typeFilter, setTypeFilter] = useState<string>('')
  const [statusFilter, setStatusFilter] = useState<string>('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  const canWrite = can(user?.role, 'billing.write')

  const { data: listRes, isLoading } = useListBillingsApiV1BillingsGet(
    {
      project_id: project.id,
      billing_type: typeFilter || undefined,
      status: statusFilter || undefined,
    },
    { query: { queryKey: ['billings', 'list', project.id, typeFilter, statusFilter] } },
  )
  const rows: BillingOut[] = listRes?.status === 200 ? listRes.data : []

  const { data: detailRes } = useGetBillingApiV1BillingsBillingIdGet(selectedId ?? '', {
    query: {
      queryKey: ['billings', 'detail', selectedId],
      enabled: Boolean(selectedId),
    },
  })
  const detail = detailRes?.status === 200 ? detailRes.data : undefined

  // AR strip — sums only frozen (issued/approved) documents.
  const live = rows.filter((b) => b.status === 'issued' || b.status === 'approved')
  const billed = live.reduce((s, b) => s + Number(b.net_amount), 0)
  const collected = live.reduce(
    (s, b) => s + (b.payments ?? []).reduce((p, x) => p + Number(x.amount), 0),
    0,
  )
  const outstanding = billed - collected

  const columns: Column<BillingOut>[] = [
    {
      key: 'no',
      header: 'Billing No.',
      render: (b) => (
        <span className="flex items-center gap-1.5 font-mono text-xs font-semibold">
          {b.billing_no}
          {b.status === 'void' && <Badge tone="red">void</Badge>}
        </span>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      render: (b) => <Badge tone={b.billing_type === 'progress' ? 'blue' : 'purple'}>
        {b.billing_type.replace('_', ' ')}
      </Badge>,
    },
    {
      key: 'pct',
      header: '% Accomp.',
      render: (b) => (
        <span className="tabular-nums">
          {Number(b.percentage_accomplished) > 0 ? `${b.percentage_accomplished}%` : '—'}
        </span>
      ),
    },
    { key: 'status', header: 'Status', render: (b) => <StatusBadge status={b.status} /> },
    {
      key: 'net',
      header: 'Net Amount',
      className: 'text-right',
      render: (b) => <span className="font-medium">{formatCurrency(b.net_amount)}</span>,
    },
    {
      key: 'paid',
      header: 'Collected',
      className: 'text-right',
      render: (b) => (
        <span className="tabular-nums text-steel">
          {formatCurrency(
            (b.payments ?? []).reduce((s, x) => s + Number(x.amount), 0).toFixed(2),
          )}
        </span>
      ),
    },
    { key: 'date', header: 'Billing Date', render: (b) => formatDate(b.billing_date) },
  ]

  return (
    <div className="space-y-4">
      {/* AR summary strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Stat label="Contract amount" value={formatCurrency(project.contract_amount)} />
        <Stat label="Billed (net)" value={formatCurrency(billed.toFixed(2))} />
        <Stat label="Collected" value={formatCurrency(collected.toFixed(2))} />
        <Stat
          label="Outstanding"
          value={formatCurrency(outstanding.toFixed(2))}
          highlight={outstanding > 0}
        />
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {TYPES.map((t) => (
            <Chip key={t || 'all'} active={typeFilter === t} onClick={() => setTypeFilter(t)}>
              {t ? t.replace('_', ' ') : 'all types'}
            </Chip>
          ))}
          <span className="mx-1 w-px bg-line" />
          {STATUSES.map((s) => (
            <Chip key={s || 'all'} active={statusFilter === s} onClick={() => setStatusFilter(s)}>
              {s || 'all statuses'}
            </Chip>
          ))}
        </div>
        {canWrite && !creating && (
          <Button onClick={() => setCreating(true)}>+ New billing</Button>
        )}
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(b) => b.id}
        loading={isLoading}
        onRowClick={(b) => {
          setSelectedId(b.id)
          setCreating(false)
        }}
        emptyMessage="No billings yet — create the first one."
      />

      {creating && (
        <BillingCreateForm
          key="new-billing"
          project={project}
          onCancel={() => setCreating(false)}
          onSaved={(id) => {
            setCreating(false)
            setSelectedId(id)
          }}
        />
      )}

      {detail && !creating && (
        <BillingDetail
          key={detail.id}
          billing={detail}
          project={project}
          canWrite={canWrite}
          canIssue={can(user?.role, 'billing.issue')}
          canApprove={can(user?.role, 'billing.approve')}
          canPay={can(user?.role, 'payment.write')}
        />
      )}
    </div>
  )
}

function Stat({
  label,
  value,
  highlight,
}: {
  label: string
  value: string
  highlight?: boolean
}) {
  return (
    <div className="rounded border border-line bg-white p-3">
      <dt className="text-xs font-semibold uppercase tracking-wide text-steel">{label}</dt>
      <dd className={`mt-1 text-sm font-medium ${highlight ? 'text-brand' : 'text-ink'}`}>
        {value}
      </dd>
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

/* ------------------------------------------------------------------ create */

function BillingCreateForm({
  project,
  onCancel,
  onSaved,
}: {
  project: Project
  onCancel: () => void
  onSaved: (id: string) => void
}) {
  const queryClient = useQueryClient()
  const [type, setType] = useState<string>('progress')
  const [billingDate, setBillingDate] = useState(TODAY())
  const [periodStart, setPeriodStart] = useState('')
  const [periodEnd, setPeriodEnd] = useState('')
  const [pct, setPct] = useState('')
  const [dpAmount, setDpAmount] = useState('')
  const [rrAmount, setRrAmount] = useState('')

  const isPrior = PRIOR_TYPES.includes(type)
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['billings'] })
    void queryClient.invalidateQueries({ queryKey: ['project', project.id] })
  }

  const create = useCreateBillingApiV1BillingsPost({
    mutation: {
      onSuccess: (r) => {
        refresh()
        if (r.status === 201) onSaved(r.data.id)
      },
    },
  })

  const valid =
    Boolean(billingDate) &&
    (!isPrior || (pct.trim() !== '' && Number(pct) >= 0 && Number(pct) <= 100)) &&
    (type !== 'downpayment' || Number(dpAmount) > 0) &&
    (type !== 'retention_release' || Number(rrAmount) > 0)

  const submit = () => {
    if (!valid || create.isPending) return
    const payload: BillingCreate = {
      project_id: project.id,
      billing_type: type as BillingCreate['billing_type'],
      billing_date: billingDate,
      period_start: isPrior && periodStart ? periodStart : null,
      period_end: isPrior && periodEnd ? periodEnd : null,
      percentage_accomplished: isPrior ? pct : null,
      downpayment_amount: type === 'downpayment' ? dpAmount : null,
      retention_release_amount: type === 'retention_release' ? rrAmount : null,
    }
    create.mutate({ data: payload })
  }

  const error = msg(create.error)

  return (
    <div className="rounded border border-brand/30 bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">New billing</h2>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={create.isPending}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!valid || create.isPending}>
            {create.isPending ? 'Creating…' : 'Create draft'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Field label="Billing type" required>
          <select className={inputClass} value={type} onChange={(e) => setType(e.target.value)}>
            <option value="progress">Progress billing</option>
            <option value="final">Final billing</option>
            <option value="downpayment">Downpayment (DP)</option>
            <option value="retention_release">Retention release (RR)</option>
          </select>
        </Field>
        <Field label="Billing date" required>
          <input
            type="date"
            className={inputClass}
            value={billingDate}
            onChange={(e) => setBillingDate(e.target.value)}
          />
        </Field>
        {isPrior && (
          <Field label="% accomplished" required>
            <input
              className={inputClass}
              value={pct}
              placeholder="e.g. 40"
              onChange={(e) => setPct(e.target.value)}
            />
          </Field>
        )}
        {isPrior && (
          <>
            <Field label="Period start">
              <input
                type="date"
                className={inputClass}
                value={periodStart}
                onChange={(e) => setPeriodStart(e.target.value)}
              />
            </Field>
            <Field label="Period end">
              <input
                type="date"
                className={inputClass}
                value={periodEnd}
                onChange={(e) => setPeriodEnd(e.target.value)}
              />
            </Field>
          </>
        )}
        {type === 'downpayment' && (
          <Field label="Downpayment amount" required>
            <input
              className={inputClass}
              value={dpAmount}
              placeholder="0.00"
              onChange={(e) => setDpAmount(e.target.value)}
            />
          </Field>
        )}
        {type === 'retention_release' && (
          <Field label="Retention release amount" required>
            <input
              className={inputClass}
              value={rrAmount}
              placeholder="0.00"
              onChange={(e) => setRrAmount(e.target.value)}
            />
          </Field>
        )}
      </div>

      <p className="mt-3 text-xs text-steel">
        {isPrior
          ? 'CONTRACT lines are copied from the approved baseline quotation; edit THIS PERIOD columns on the draft before issuing.'
          : type === 'downpayment'
            ? 'Creates a single "Downpayment" line — recoup it on later progress billings.'
            : 'Creates a single "Retention release" line.'}
      </p>
      {error && <p className="mt-2 text-sm text-brand">{error}</p>}
    </div>
  )
}

/* ------------------------------------------------------------------ detail */

function BillingDetail({
  billing,
  project,
  canWrite,
  canIssue,
  canApprove,
  canPay,
}: {
  billing: BillingOut
  project: Project
  canWrite: boolean
  canIssue: boolean
  canApprove: boolean
  canPay: boolean
}) {
  const queryClient = useQueryClient()
  const id = billing.id
  const isDraft = billing.status === 'draft'
  const isLive = billing.status === 'issued' || billing.status === 'approved'
  const isPrior = PRIOR_TYPES.includes(billing.billing_type)
  const singleLine = !isPrior

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['billings'] })
    void queryClient.invalidateQueries({ queryKey: ['project', project.id] })
  }

  const issue = useIssueBillingApiV1BillingsBillingIdIssuePost({
    mutation: { onSuccess: refresh },
  })
  const approve = useApproveBillingApiV1BillingsBillingIdApprovePost({
    mutation: { onSuccess: refresh },
  })
  const voidBilling = useVoidBillingApiV1BillingsBillingIdVoidPost({
    mutation: { onSuccess: refresh },
  })
  const actions = [issue, approve, voidBilling]
  const pending = actions.some((a) => a.isPending)
  const failure = actions.map((a) => msg(a.error)).find((m) => m) ?? null

  const [downloading, setDownloading] = useState(false)
  const downloadPdf = async () => {
    setDownloading(true)
    try {
      await api.download(`/billings/${id}/pdf`, `${billing.billing_no}.pdf`)
    } catch (e) {
      window.alert(msg(e) ?? 'PDF download failed.')
    } finally {
      setDownloading(false)
    }
  }

  const collected = (billing.payments ?? []).reduce((s, x) => s + Number(x.amount), 0)

  return (
    <div className="rounded border border-line bg-white p-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-mono text-base font-semibold text-ink">{billing.billing_no}</h2>
            <StatusBadge status={billing.status} />
            <Badge tone={isPrior ? 'blue' : 'purple'}>
              {billing.billing_type.replace('_', ' ')}
            </Badge>
          </div>
          <p className="mt-1 text-xs text-steel">
            Billing date {formatDate(billing.billing_date)} · Period{' '}
            {formatDate(billing.period_start)} – {formatDate(billing.period_end)} ·{' '}
            {Number(billing.percentage_accomplished) > 0
              ? `${billing.percentage_accomplished}% accomplished`
              : 'no % yet'}
            {billing.issued_at ? ` · Issued ${formatDate(billing.issued_at)}` : ''}
          </p>
        </div>
        <div className="text-right text-sm">
          <div className="text-steel">
            Subtotal (Σ to-date) {formatCurrency(billing.subtotal)}
          </div>
          <div className="text-steel">
            VAT (12%, inclusive) {formatCurrency(billing.vat_amount)}
          </div>
          <div className="text-steel">
            Less recoup/ret/tax{' '}
            {formatCurrency(
              (
                Number(billing.downpayment_recoupment) +
                Number(billing.retention_amount) +
                Number(billing.withholding_tax)
              ).toFixed(2),
            )}
          </div>
          <div className="font-semibold text-ink">
            Net amount due {formatCurrency(billing.net_amount)}
          </div>
        </div>
      </div>

      {billing.void_reason && (
        <p className="mt-2 rounded border border-brand/30 bg-brand-light px-3 py-1.5 text-xs text-brand">
          Voided {formatDate(billing.voided_at)} — {billing.void_reason}
        </p>
      )}

      {/* Items: CONTRACT / PREVIOUS / THIS PERIOD / TO-DATE */}
      <BillingItemsSection
        billing={billing}
        editable={isDraft && isPrior && canWrite}
        singleLine={singleLine}
      />

      {/* Draft header editor */}
      {isDraft && canWrite && (
        <BillingHeaderSection billing={billing} onSaved={refresh} />
      )}

      {/* Payments */}
      {isLive && (
        <PaymentsSection billing={billing} canPay={canPay} onSaved={refresh} />
      )}

      {/* Actions */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {isDraft && canIssue && (
          <Button
            onClick={() => {
              if (
                window.confirm(
                  `Issue ${billing.billing_no}? Totals, previous/to-date columns and the VAT split freeze at this moment.`,
                )
              ) {
                issue.mutate({ billingId: id })
              }
            }}
            disabled={pending}
          >
            {issue.isPending ? 'Issuing…' : 'Issue billing'}
          </Button>
        )}
        {billing.status === 'issued' && canApprove && (
          <Button
            onClick={() => approve.mutate({ billingId: id })}
            disabled={pending}
          >
            {approve.isPending ? 'Approving…' : 'Approve'}
          </Button>
        )}
        {isLive && canWrite && (
          <Button
            variant="danger"
            disabled={pending || (billing.payments ?? []).length > 0}
            title={
              (billing.payments ?? []).length > 0
                ? 'A billing with recorded payments cannot be voided'
                : undefined
            }
            onClick={() => {
              const reason = window.prompt(
                `Void ${billing.billing_no}? Enter a reason (required):`,
              )
              if (reason && reason.trim().length >= 3) {
                voidBilling.mutate({ billingId: id, data: { reason: reason.trim() } })
              } else if (reason !== null) {
                window.alert('A reason of at least 3 characters is required.')
              }
            }}
          >
            Void
          </Button>
        )}
        <Button variant="secondary" onClick={downloadPdf} disabled={downloading}>
          {downloading ? 'Preparing…' : 'Download PDF'}
        </Button>
        {pending && <span className="text-xs text-steel">Working…</span>}
        {failure && <span className="text-xs text-brand">{failure}</span>}
      </div>
      <p className="mt-2 text-xs text-steel">
        Collected {formatCurrency(collected.toFixed(2))} against this billing · numbers reuse only
        after void.
      </p>
    </div>
  )
}

/* ------------------------------------------------------------------ items */

function BillingItemsSection({
  billing,
  editable,
  singleLine,
}: {
  billing: BillingOut
  editable: boolean
  singleLine: boolean
}) {
  const queryClient = useQueryClient()
  const toDraft = (items: NonNullable<BillingOut['items']>) =>
    Object.fromEntries(
      items.map((i) => [
        i.id,
        {
          line_no: i.line_no,
          period_qty: i.period_qty,
          period_acc_percent: i.period_acc_percent,
          period_amount: i.period_amount,
          period_weight_percent: i.period_weight_percent,
        },
      ]),
    )
  const [draft, setDraft] = useState<Record<string, BillingItemIn>>(() =>
    toDraft(billing.items ?? []),
  )

  const saveItems = useUpdateItemsApiV1BillingsBillingIdItemsPut({
    mutation: {
      onSuccess: (r) => {
        // Re-seed from the server's normalized Decimals so "dirty" clears.
        if (r.status === 200) setDraft(toDraft(r.data.items ?? []))
        void queryClient.invalidateQueries({ queryKey: ['billings'] })
      },
    },
  })
  const items = billing.items ?? []
  const dirty = items.some((i) => {
    const d = draft[i.id]
    return (
      d &&
      (d.period_qty !== i.period_qty ||
        d.period_acc_percent !== i.period_acc_percent ||
        d.period_amount !== i.period_amount)
    )
  })

  const setField = (itemId: string, key: keyof BillingItemIn, value: string) =>
    setDraft((d) => ({ ...d, [itemId]: { ...d[itemId], [key]: value } }))

  return (
    <div className="mt-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-ink">Progress lines</h3>
        {editable && (
          <div className="flex items-center gap-2">
            {dirty && <span className="text-xs text-amber-600">Unsaved period changes</span>}
            <Button
              variant="secondary"
              disabled={!dirty || saveItems.isPending}
              onClick={() =>
                saveItems.mutate({
                  billingId: billing.id,
                  data: {
                    items: items.map((i) => draft[i.id]),
                  },
                })
              }
            >
              {saveItems.isPending ? 'Saving…' : 'Save THIS PERIOD'}
            </Button>
          </div>
        )}
      </div>
      {saveItems.error && (
        <p className="mb-2 text-sm text-brand">{msg(saveItems.error)}</p>
      )}

      <div className="overflow-x-auto rounded border border-line">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-line bg-label">
              <th className="px-2 py-2 text-left text-xs font-semibold uppercase text-steel">
                #
              </th>
              <th className="px-2 py-2 text-left text-xs font-semibold uppercase text-steel">
                Description
              </th>
              <th className="px-2 py-2 text-right text-xs font-semibold uppercase text-steel">
                Contract
              </th>
              <th className="px-2 py-2 text-right text-xs font-semibold uppercase text-steel">
                Previous
              </th>
              <th className="px-2 py-2 text-right text-xs font-semibold uppercase text-steel">
                This period
              </th>
              <th className="px-2 py-2 text-right text-xs font-semibold uppercase text-steel">
                To date
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => {
              const d = draft[i.id]
              return (
                <tr key={i.id} className="border-b border-line/60 last:border-0">
                  <td className="px-2 py-1.5 text-steel">{i.line_no}</td>
                  <td className="min-w-[200px] px-2 py-1.5">
                    {i.description}
                    <span className="ml-2 text-xs text-steel">
                      {i.contract_qty} {i.unit} × {i.unit_price}
                    </span>
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {formatCurrency(i.contract_amount)}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-steel">
                    {formatCurrency(i.prev_amount)}
                  </td>
                  <td className="px-2 py-1.5 text-right">
                    {editable ? (
                      <div className="flex flex-col items-end gap-1">
                        <input
                          className={`${inputClass} w-32 text-right tabular-nums`}
                          value={d?.period_amount ?? '0.00'}
                          title="This period amount"
                          onChange={(e) => setField(i.id, 'period_amount', e.target.value)}
                        />
                        <div className="flex gap-1">
                          <input
                            className={`${inputClass} w-20 text-right tabular-nums`}
                            value={d?.period_qty ?? '0'}
                            title="This period qty"
                            onChange={(e) => setField(i.id, 'period_qty', e.target.value)}
                          />
                          <input
                            className={`${inputClass} w-20 text-right tabular-nums`}
                            value={d?.period_acc_percent ?? '0'}
                            title="This period % accomplished"
                            onChange={(e) =>
                              setField(i.id, 'period_acc_percent', e.target.value)
                            }
                          />
                        </div>
                      </div>
                    ) : (
                      <span className="tabular-nums">
                        {formatCurrency(i.period_amount)}
                        <span className="ml-1 text-xs text-steel">
                          ({i.period_qty} / {i.period_acc_percent}%)
                        </span>
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-1.5 text-right font-medium tabular-nums">
                    {formatCurrency(i.todate_amount)}
                    <span className="ml-1 text-xs text-steel">{i.todate_acc_percent}%</span>
                  </td>
                </tr>
              )
            })}
            {items.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-4 text-center text-sm text-steel">
                  No contract lines yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {singleLine && (
        <p className="mt-1 text-xs text-steel">
          Single-line billing (DP/RR) — line columns are server-managed.
        </p>
      )}
    </div>
  )
}

/* ------------------------------------------------------- draft header edit */

function BillingHeaderSection({
  billing,
  onSaved,
}: {
  billing: BillingOut
  onSaved: () => void
}) {
  const [form, setForm] = useState(() => ({
    billing_date: billing.billing_date,
    period_start: billing.period_start ?? '',
    period_end: billing.period_end ?? '',
    percentage_accomplished: billing.percentage_accomplished,
    downpayment_recoupment: billing.downpayment_recoupment,
    retention_amount: billing.retention_amount,
    withholding_tax: billing.withholding_tax,
  }))

  const save = useUpdateHeaderApiV1BillingsBillingIdPatch({
    mutation: { onSuccess: onSaved },
  })
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }))

  const submit = () => {
    const payload: BillingHeaderUpdate = {
      billing_date: form.billing_date || null,
      period_start: form.period_start || null,
      period_end: form.period_end || null,
      percentage_accomplished: form.percentage_accomplished || null,
      downpayment_recoupment: form.downpayment_recoupment || null,
      retention_amount: form.retention_amount || null,
      withholding_tax: form.withholding_tax || null,
    }
    save.mutate({ billingId: billing.id, data: payload })
  }

  return (
    <div className="mt-4 rounded border border-dashed border-line p-3">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-ink">Draft header</h3>
        <Button
          onClick={submit}
          disabled={save.isPending}
          variant="secondary"
        >
          {save.isPending ? 'Saving…' : 'Save header'}
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Field label="Billing date">
          <input
            type="date"
            className={inputClass}
            value={form.billing_date}
            onChange={set('billing_date')}
          />
        </Field>
        <Field label="Period start">
          <input
            type="date"
            className={inputClass}
            value={form.period_start}
            onChange={set('period_start')}
          />
        </Field>
        <Field label="Period end">
          <input
            type="date"
            className={inputClass}
            value={form.period_end}
            onChange={set('period_end')}
          />
        </Field>
        <Field label="% accomplished">
          <input
            className={inputClass}
            value={form.percentage_accomplished}
            onChange={set('percentage_accomplished')}
          />
        </Field>
        <Field label="DP recoupment">
          <input
            className={inputClass}
            value={form.downpayment_recoupment}
            onChange={set('downpayment_recoupment')}
          />
        </Field>
        <Field label="Retention withheld">
          <input
            className={inputClass}
            value={form.retention_amount}
            onChange={set('retention_amount')}
          />
        </Field>
        <Field label="Withholding tax">
          <input
            className={inputClass}
            value={form.withholding_tax}
            onChange={set('withholding_tax')}
          />
        </Field>
      </div>
      {save.error && <p className="mt-2 text-sm text-brand">{msg(save.error)}</p>}
    </div>
  )
}

/* ---------------------------------------------------------------- payments */

function PaymentsSection({
  billing,
  canPay,
  onSaved,
}: {
  billing: BillingOut
  canPay: boolean
  onSaved: () => void
}) {
  const payments = billing.payments ?? []
  const collected = payments.reduce((s, x) => s + Number(x.amount), 0)
  const outstanding = Number(billing.net_amount) - collected
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({
    payment_date: TODAY(),
    amount: '',
    method: 'bank_transfer' as PaymentCreate['method'],
    reference_no: '',
    remarks: '',
  })

  const record = useRecordPaymentApiV1BillingsBillingIdPaymentsPost({
    mutation: {
      onSuccess: (r) => {
        if (r.status === 201) {
          setOpen(false)
          setForm((f) => ({ ...f, amount: '', reference_no: '', remarks: '' }))
          onSaved()
        }
      },
    },
  })

  const valid = Boolean(form.payment_date) && Number(form.amount) > 0

  return (
    <div className="mt-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-ink">
          Payments{' '}
          <span className="font-normal text-steel">
            ({formatCurrency(collected.toFixed(2))} of {formatCurrency(billing.net_amount)})
          </span>
        </h3>
        {canPay && (
          <Button variant="secondary" onClick={() => setOpen((o) => !o)}>
            {open ? 'Close' : '+ Record payment'}
          </Button>
        )}
      </div>

      {open && (
        <div className="mb-3 grid grid-cols-1 gap-3 rounded border border-brand/30 bg-label/40 p-3 md:grid-cols-5">
          <Field label="Date" required>
            <input
              type="date"
              className={inputClass}
              value={form.payment_date}
              onChange={(e) => setForm((f) => ({ ...f, payment_date: e.target.value }))}
            />
          </Field>
          <Field label={`Amount (max ${outstanding.toFixed(2)})`} required>
            <input
              className={inputClass}
              value={form.amount}
              placeholder="0.00"
              onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
            />
          </Field>
          <Field label="Method">
            <select
              className={inputClass}
              value={form.method}
              onChange={(e) =>
                setForm((f) => ({ ...f, method: e.target.value as PaymentCreate['method'] }))
              }
            >
              {METHODS.map((m) => (
                <option key={m} value={m}>
                  {m.replace('_', ' ')}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Reference no.">
            <input
              className={inputClass}
              value={form.reference_no}
              placeholder="OR / check no."
              onChange={(e) => setForm((f) => ({ ...f, reference_no: e.target.value }))}
            />
          </Field>
          <div className="flex items-end gap-2">
            <Button
              disabled={!valid || record.isPending}
              onClick={() =>
                record.mutate({
                  billingId: billing.id,
                  data: {
                    payment_date: form.payment_date,
                    amount: form.amount,
                    method: form.method,
                    reference_no: form.reference_no.trim() || null,
                    remarks: form.remarks.trim() || null,
                  },
                })
              }
            >
              {record.isPending ? 'Saving…' : 'Record'}
            </Button>
          </div>
          {record.error && (
            <p className="col-span-full text-sm text-brand">{msg(record.error)}</p>
          )}
        </div>
      )}

      {payments.length === 0 ? (
        <p className="text-sm text-steel">No payments recorded yet.</p>
      ) : (
        <div className="overflow-x-auto rounded border border-line">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-line bg-label">
                {['Date', 'Amount', 'Method', 'Reference', 'Remarks'].map((h) => (
                  <th
                    key={h}
                    className="px-3 py-2 text-left text-xs font-semibold uppercase text-steel"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id} className="border-b border-line/60 last:border-0">
                  <td className="px-3 py-1.5">{formatDate(p.payment_date)}</td>
                  <td className="px-3 py-1.5 font-medium tabular-nums">
                    {formatCurrency(p.amount)}
                  </td>
                  <td className="px-3 py-1.5 capitalize">{p.method.replace('_', ' ')}</td>
                  <td className="px-3 py-1.5 font-mono text-xs">{p.reference_no ?? '—'}</td>
                  <td className="px-3 py-1.5 text-steel">{p.remarks ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
