/**
 * Warranty & Acceptance tab (workspace /projects/:id/warranty).
 *
 * Work Acceptance & Warranty Certificate (sample format 2). Flow mirrors the
 * backend: create draft (WAC-{YYYY}-{NNNN}) → draft edits (full replacement)
 * → issue (snapshots the customer, freezes dates + warranty period, defaults
 * warranty_end to start + 1 year) → sign (customer's Accepted By block) →
 * void with reason. Drafts may enter the bin (soft delete, restorable);
 * issued/signed/void are never deleted.
 *
 * The sample has no warranty field — we ADDED warranty_start/end (spec gap
 * flagged in docs/DATA_MODEL.md).
 *
 * UI: dashboard-style stat tiles + a tech-card register (counted mono filter
 * chips) + sortable DataTable (client-side, opt-in per column via sortValue).
 */
import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useOutletContext } from 'react-router-dom'
import { api, ApiError } from '../../../shared/lib/api'
import { formatDate } from '../../../shared/lib/formatters'
import { ConfirmDialog } from '../../../shared/ui/ConfirmDialog'
import { DataTable, type Column } from '../../../shared/ui/DataTable'
import { Chip, FilterChip, Icon, PanelHead, StatTile } from '../../../shared/ui/Panel'
import { Badge, StatusBadge } from '../../../shared/ui/StatusBadge'
import { Button, Field, inputClass } from '../../../shared/ui/form-controls'
import {
  useCreateWacApiV1CertificatesWacPost,
  useDeleteWacApiV1CertificatesWacWacIdDelete,
  useGetWacApiV1CertificatesWacWacIdGet,
  useIssueWacApiV1CertificatesWacWacIdIssuePost,
  useListWacsApiV1CertificatesWacGet,
  useSignWacApiV1CertificatesWacWacIdSignPost,
  useUpdateWacApiV1CertificatesWacWacIdPut,
  useVoidWacApiV1CertificatesWacWacIdVoidPost,
} from '../../../shared/api/generated/endpoints'
import type {
  WacListOut,
  WacOut,
  WacUpdate,
} from '../../../shared/api/generated/model'
import { useAuth } from '../../auth/auth'
import { can } from '../../auth/permissions'
import type { Project } from '../ProjectWorkspacePage'

const STATUSES = ['', 'draft', 'issued', 'signed', 'void'] as const

/** Shield-with-check — the WAC register mark. */
const ICON_WAC = (
  <>
    <path d="M12 3 5 6v5.5c0 4.2 2.9 7.9 7 9.5 4.1-1.6 7-5.3 7-9.5V6l-7-3Z" />
    <path d="m9 12 2 2 4-4" />
  </>
)

function msg(err: unknown): string | null {
  if (err instanceof ApiError) return err.message
  if (err instanceof Error) return err.message
  return null
}

export function WacTab() {
  const { project } = useOutletContext<{ project: Project }>()
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [statusFilter, setStatusFilter] = useState<string>('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)

  const canWrite = can(user?.role, 'certificate.write')
  const canIssue = can(user?.role, 'certificate.issue')

  const { data: listRes, isLoading, error: listError } = useListWacsApiV1CertificatesWacGet(
    { project_id: project.id, limit: 500 },
    { query: { queryKey: ['wacs', 'tab', project.id] } },
  )
  const allRows: WacListOut[] = listRes?.status === 200 ? listRes.data : []
  /* status filter runs client-side so every chip keeps an accurate count */
  const rows = statusFilter ? allRows.filter((w) => w.status === statusFilter) : allRows
  const counts = new Map<string, number>()
  for (const w of allRows) counts.set(w.status, (counts.get(w.status) ?? 0) + 1)

  const { data: detailRes } = useGetWacApiV1CertificatesWacWacIdGet(selectedId ?? '', {
    query: {
      queryKey: ['wac', selectedId],
      enabled: Boolean(selectedId),
    },
  })
  const detail = detailRes?.status === 200 ? detailRes.data : undefined

  const create = useCreateWacApiV1CertificatesWacPost({
    mutation: {
      onSuccess: (r) => {
        if (r.status !== 201) return
        void queryClient.invalidateQueries({ queryKey: ['wacs'] })
        setSelectedId(r.data.id)
        setEditing(true)
      },
    },
  })
  const createError = msg(create.error)

  const columns: Column<WacListOut>[] = [
    {
      key: 'wac_no',
      header: 'WAC No.',
      sortValue: (w) => w.wac_no,
      render: (w) => <span className="font-mono text-xs font-semibold text-brand">{w.wac_no}</span>,
    },
    {
      key: 'customer',
      header: 'Customer',
      sortValue: (w) => w.customer_snapshot ?? null,
      render: (w) => (
        <span className="text-steel">{w.customer_snapshot ?? '— (set at issue)'}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (w) => w.status,
      render: (w) => <StatusBadge status={w.status} />,
    },
    {
      key: 'completion',
      header: 'Completion',
      sortValue: (w) => w.completion_date ?? null,
      render: (w) => <span className="text-steel">{formatDate(w.completion_date)}</span>,
    },
    {
      key: 'warranty',
      header: 'Warranty ends',
      sortValue: (w) => w.warranty_end_date ?? null,
      render: (w) => <span className="text-steel">{formatDate(w.warranty_end_date)}</span>,
    },
    {
      key: 'created',
      header: 'Created',
      sortValue: (w) => w.created_at,
      render: (w) => <span className="text-steel">{formatDate(w.created_at)}</span>,
    },
  ]

  return (
    <div className="space-y-4">
      {/* Summary tiles */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="Certificates"
          value={allRows.length}
          tone="red"
          delay={1}
          loading={isLoading}
        />
        <StatTile
          label="Drafts"
          value={counts.get('draft') ?? 0}
          tone="amber"
          delay={2}
          loading={isLoading}
        />
        <StatTile
          label="Issued"
          value={counts.get('issued') ?? 0}
          tone="blue"
          delay={3}
          loading={isLoading}
        />
        <StatTile
          label="Signed"
          value={counts.get('signed') ?? 0}
          tone="green"
          delay={4}
          loading={isLoading}
        />
      </div>

      {/* Register */}
      <div className="tech-card anim-fade-up delay-3 rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
        <PanelHead
          icon={ICON_WAC}
          title="WAC register"
          right={
            <div className="flex flex-wrap items-center gap-2">
              {canWrite && (
                <span className="flex items-center gap-2">
                  {createError && <span className="text-xs text-brand">{createError}</span>}
                  <Button
                    onClick={() => create.mutate({ data: { project_id: project.id } })}
                    disabled={create.isPending}
                  >
                    {create.isPending ? 'Creating…' : '+ New WAC'}
                  </Button>
                </span>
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
              count={s ? (counts.get(s) ?? 0) : allRows.length}
              onClick={() => setStatusFilter(s)}
            >
              {s || 'all'}
            </FilterChip>
          ))}
        </div>

        <div className="mt-3.5">
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(w) => w.id}
            loading={isLoading}
            error={listError}
            defaultSort={{ key: 'created', dir: 'desc' }}
            onRowClick={(w) => {
              setSelectedId(w.id)
              setEditing(false)
            }}
            emptyMessage={
              statusFilter
                ? 'No certificates with this status.'
                : 'No work acceptance certificates for this project yet.'
            }
          />
        </div>
      </div>

      {detail && (
        <WacDetail
          key={detail.id}
          wac={detail}
          project={project}
          editing={editing}
          onEditingChange={setEditing}
          onBinned={() => setSelectedId(null)}
          canWrite={canWrite}
          canIssue={canIssue}
        />
      )}
    </div>
  )
}

/** Read-only label/value pair for the certificate detail view. */
function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-line/50 bg-label/40 px-3.5 py-2.5">
      <dt className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-steel">
        {label}
      </dt>
      <dd className="mt-1 text-sm text-ink">{children}</dd>
    </div>
  )
}

/* ------------------------------------------------------------------ detail */

function WacDetail({
  wac,
  project,
  editing,
  onEditingChange,
  onBinned,
  canWrite,
  canIssue,
}: {
  wac: WacOut
  project: Project
  editing: boolean
  onEditingChange: (v: boolean) => void
  onBinned: () => void
  canWrite: boolean
  canIssue: boolean
}) {
  const queryClient = useQueryClient()
  const [dialog, setDialog] = useState<'issue' | 'sign' | 'void' | null>(null)
  const [confirmingBin, setConfirmingBin] = useState(false)
  const [downloading, setDownloading] = useState(false)

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['wacs'] })
    void queryClient.invalidateQueries({ queryKey: ['wac', wac.id] })
  }

  const issue = useIssueWacApiV1CertificatesWacWacIdIssuePost({
    mutation: {
      onSuccess: (r) => {
        if (r.status === 200) {
          setDialog(null)
          refresh()
        }
      },
    },
  })
  const sign = useSignWacApiV1CertificatesWacWacIdSignPost({
    mutation: {
      onSuccess: (r) => {
        if (r.status === 200) {
          setDialog(null)
          refresh()
        }
      },
    },
  })
  const voidWac = useVoidWacApiV1CertificatesWacWacIdVoidPost({
    mutation: {
      onSuccess: (r) => {
        if (r.status === 200) {
          setDialog(null)
          refresh()
        }
      },
    },
  })
  // Move to bin (soft delete) — drafts only; issued/signed/void certificates
  // are permanent records that keep using the void flow (docs/SOFT_DELETE_PLAN D1).
  const bin = useDeleteWacApiV1CertificatesWacWacIdDelete({
    mutation: {
      onSuccess: (r) => {
        if (r.status !== 204) return
        refresh()
        void queryClient.invalidateQueries({ queryKey: ['bin'] })
        onBinned()
      },
    },
  })
  const actions = [issue, sign, voidWac, bin]
  const pending = actions.some((a) => a.isPending)
  const failure = actions.map((a) => msg(a.error)).find((m) => m) ?? null

  const isDraft = wac.status === 'draft'
  const isIssued = wac.status === 'issued'
  const canVoid = isDraft || isIssued || wac.status === 'signed'

  const downloadPdf = async () => {
    setDownloading(true)
    try {
      await api.download(`/certificates/wac/${wac.id}/pdf`, `${wac.wac_no}.pdf`)
    } catch (e) {
      window.alert(msg(e) ?? 'PDF download failed.')
    } finally {
      setDownloading(false)
    }
  }

  const warranty =
    wac.warranty_start_date && wac.warranty_end_date
      ? `${formatDate(wac.warranty_start_date)} – ${formatDate(wac.warranty_end_date)}`
      : '— (defaults to 1 year at issue)'

  return (
    <div className="tech-card anim-fade-up rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-label text-steel transition group-hover:bg-brand-light group-hover:text-brand">
            <Icon d={ICON_WAC} />
          </span>
          <span className="flex flex-wrap items-center gap-2">
            <h2 className="font-mono text-sm font-bold tracking-wide text-brand">{wac.wac_no}</h2>
            <StatusBadge status={wac.status} />
            {wac.customer_snapshot && <Badge tone="blue">customer snapshotted</Badge>}
          </span>
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {isDraft && canWrite && !editing && (
            <Button variant="secondary" onClick={() => onEditingChange(true)}>
              Edit draft
            </Button>
          )}
          {isDraft && canIssue && !editing && (
            <Button onClick={() => setDialog('issue')} disabled={pending}>
              Issue
            </Button>
          )}
          {isIssued && canWrite && (
            <Button onClick={() => setDialog('sign')} disabled={pending}>
              Sign
            </Button>
          )}
          {canVoid && canWrite && (
            <Button variant="danger" onClick={() => setDialog('void')} disabled={pending}>
              Void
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
          <Button variant="secondary" onClick={downloadPdf} disabled={downloading}>
            {downloading ? 'Preparing…' : 'Download PDF'}
          </Button>
        </div>
      </div>

      <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-steel">
        <span className="font-medium text-ink">{project.subject}</span>
        <span aria-hidden>·</span>
        <span>PO {wac.po_number || '—'}</span>
        <span aria-hidden>·</span>
        <span>Network {wac.network_no || '—'}</span>
        <span aria-hidden>·</span>
        <span>{wac.location || project.location || '—'}</span>
        <span aria-hidden>·</span>
        <span>Completion {formatDate(wac.completion_date)}</span>
        {wac.issued_at && (
          <>
            <span aria-hidden>·</span>
            <span>Issued {formatDate(wac.issued_at)}</span>
          </>
        )}
      </p>

      {wac.void_reason && (
        <p className="mt-3 rounded-xl border border-brand/30 bg-brand-light px-3.5 py-2 text-xs text-brand">
          Voided {formatDate(wac.voided_at)} — {wac.void_reason}
        </p>
      )}
      {failure && (
        <p className="mt-3 rounded-xl border border-brand/30 bg-brand-light px-3.5 py-2 text-xs text-brand">
          {failure}
        </p>
      )}

      {/* Dialogs */}
      {dialog === 'issue' && (
        <IssueForm
          wac={wac}
          busy={issue.isPending}
          error={msg(issue.error)}
          onCancel={() => setDialog(null)}
          onConfirm={(data) => issue.mutate({ wacId: wac.id, data })}
        />
      )}
      {dialog === 'sign' && (
        <SignForm
          busy={sign.isPending}
          error={msg(sign.error)}
          onCancel={() => setDialog(null)}
          onConfirm={(data) => sign.mutate({ wacId: wac.id, data })}
        />
      )}
      {dialog === 'void' && (
        <VoidForm
          label={wac.wac_no}
          busy={voidWac.isPending}
          error={msg(voidWac.error)}
          onCancel={() => setDialog(null)}
          onConfirm={(reason) => voidWac.mutate({ wacId: wac.id, data: { reason } })}
        />
      )}

      {/* Body */}
      {editing && isDraft ? (
        <WacEditor
          wac={wac}
          project={project}
          onCancel={() => onEditingChange(false)}
          onSaved={refresh}
        />
      ) : (
        <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Info label="Customer">
            {wac.customer_snapshot ?? '— (snapshotted at issue)'}
          </Info>
          <Info label="PO Number">{wac.po_number || '—'}</Info>
          <Info label="Network No.">{wac.network_no || '—'}</Info>
          <Info label="Location">{wac.location || '—'}</Info>
          <Info label="Scope of Supply">{wac.scope_of_supply || '—'}</Info>
          <Info label="Completion Date">{formatDate(wac.completion_date)}</Info>
          <Info label="Warranty Period">{warranty}</Info>
          <Info label="Certified By">
            {wac.certified_by_name
              ? `${wac.certified_by_name}${wac.certified_by_position ? `, ${wac.certified_by_position}` : ''}`
              : '—'}
          </Info>
          <Info label="Accepted By">
            {wac.accepted_by_name
              ? `${wac.accepted_by_name}${wac.accepted_by_position ? `, ${wac.accepted_by_position}` : ''}${wac.accepted_by_org ? ` (${wac.accepted_by_org})` : ''}`
              : '—'}
          </Info>
        </dl>
      )}

      {/* Move to bin — confirmed, then the certificate leaves the register */}
      <ConfirmDialog
        open={confirmingBin}
        title={`Move ${wac.wac_no} to the bin?`}
        message={
          <>
            The draft certificate leaves this project&rsquo;s register but nothing is
            destroyed — it stays in the Bin with its audit record and can be restored at any
            time. Its number is never reused.
            <br />
            <br />
            Issued, signed, and void certificates are permanent records and cannot enter the
            bin; mistake-recovery for those stays on the{' '}
            <span className="font-semibold text-ink">Void</span> flow.
          </>
        }
        confirmLabel="Move to bin"
        busy={bin.isPending}
        error={msg(bin.error)}
        onConfirm={() => bin.mutate({ wacId: wac.id })}
        onCancel={() => {
          setConfirmingBin(false)
          bin.reset()
        }}
      />
    </div>
  )
}

/* ------------------------------------------------------------------ editor */

function WacEditor({
  wac,
  project,
  onCancel,
  onSaved,
}: {
  wac: WacOut
  project: Project
  onCancel: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState(() => ({
    po_number: wac.po_number ?? project.po_number ?? '',
    scope_of_supply: wac.scope_of_supply ?? '',
    network_no: wac.network_no ?? project.network_no ?? '',
    location: wac.location ?? project.location ?? '',
    completion_date: wac.completion_date ?? project.completion_date ?? '',
    warranty_start_date: wac.warranty_start_date ?? '',
    warranty_end_date: wac.warranty_end_date ?? '',
  }))

  const save = useUpdateWacApiV1CertificatesWacWacIdPut({
    mutation: {
      onSuccess: (r) => {
        if (r.status === 200) onSaved()
      },
    },
  })

  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }))

  const submit = () => {
    if (save.isPending) return
    const payload: WacUpdate = {
      po_number: form.po_number.trim() || null,
      scope_of_supply: form.scope_of_supply.trim() || null,
      network_no: form.network_no.trim() || null,
      location: form.location.trim() || null,
      completion_date: form.completion_date || null,
      warranty_start_date: form.warranty_start_date || null,
      warranty_end_date: form.warranty_end_date || null,
    }
    save.mutate({ wacId: wac.id, data: payload })
  }

  const error = msg(save.error)

  return (
    <div className="mt-4 space-y-4 rounded-xl border border-dashed border-line/70 bg-label/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">Edit draft — {wac.wac_no}</h3>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={save.isPending}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={save.isPending}>
            {save.isPending ? 'Saving…' : 'Save draft'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Field label="PO Number">
          <input className={inputClass} value={form.po_number} onChange={set('po_number')} />
        </Field>
        <Field label="Network No.">
          <input className={inputClass} value={form.network_no} onChange={set('network_no')} />
        </Field>
        <Field label="Location">
          <input className={inputClass} value={form.location} onChange={set('location')} />
        </Field>
        <Field label="Completion Date">
          <input
            type="date"
            className={inputClass}
            value={form.completion_date}
            onChange={set('completion_date')}
          />
        </Field>
        <Field label="Warranty Start">
          <input
            type="date"
            className={inputClass}
            value={form.warranty_start_date}
            onChange={set('warranty_start_date')}
          />
        </Field>
        <Field label="Warranty End">
          <input
            type="date"
            className={inputClass}
            value={form.warranty_end_date}
            onChange={set('warranty_end_date')}
          />
        </Field>
      </div>
      <Field label="Scope of Supply">
        <textarea
          className={`${inputClass} min-h-[70px]`}
          value={form.scope_of_supply}
          onChange={set('scope_of_supply')}
          placeholder="What was supplied / installed"
        />
      </Field>

      {error && <p className="text-sm text-brand">{error}</p>}
      <p className="text-xs text-steel">
        Warranty period defaults to completion date + 1 year at issue when left blank. Issue
        snapshots the customer and locks the certificate.
      </p>
    </div>
  )
}

/* ---------------------------------------------------------------- dialogs */

function IssueForm({
  wac,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  wac: WacOut
  busy: boolean
  error: string | null
  onCancel: () => void
  onConfirm: (data: {
    completion_date?: string | null
    warranty_start_date?: string | null
    warranty_end_date?: string | null
    certified_by_name?: string | null
    certified_by_position?: string | null
  }) => void
}) {
  const [form, setForm] = useState({
    completion_date: wac.completion_date ?? '',
    warranty_start_date: wac.warranty_start_date ?? '',
    warranty_end_date: wac.warranty_end_date ?? '',
    certified_by_name: '',
    certified_by_position: '',
  })
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }))

  return (
    <div className="mt-4 rounded-xl border border-brand/30 bg-label/50 p-4">
      <h3 className="mb-2 text-sm font-semibold text-ink">Issue {wac.wac_no}</h3>
      <p className="mb-3 text-xs text-steel">
        Snapshots the customer and freezes dates + warranty period (blank warranty end defaults to
        start + 1 year). Certified By defaults to you.
      </p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Field label="Completion date">
          <input
            type="date"
            className={inputClass}
            value={form.completion_date}
            onChange={set('completion_date')}
          />
        </Field>
        <span className="hidden lg:block" />
        <Field label="Warranty start">
          <input
            type="date"
            className={inputClass}
            value={form.warranty_start_date}
            onChange={set('warranty_start_date')}
          />
        </Field>
        <Field label="Warranty end (blank = start + 1 year)">
          <input
            type="date"
            className={inputClass}
            value={form.warranty_end_date}
            onChange={set('warranty_end_date')}
          />
        </Field>
        <Field label="Certified by (name)">
          <input
            className={inputClass}
            value={form.certified_by_name}
            onChange={set('certified_by_name')}
            placeholder="Defaults to current user"
          />
        </Field>
        <Field label="Certified by (position)">
          <input
            className={inputClass}
            value={form.certified_by_position}
            onChange={set('certified_by_position')}
            placeholder="Defaults to your role title"
          />
        </Field>
      </div>
      {error && <p className="mt-3 text-sm text-brand">{error}</p>}
      <div className="mt-3 flex gap-2">
        <Button
          onClick={() =>
            onConfirm({
              completion_date: form.completion_date || null,
              warranty_start_date: form.warranty_start_date || null,
              warranty_end_date: form.warranty_end_date || null,
              certified_by_name: form.certified_by_name.trim() || null,
              certified_by_position: form.certified_by_position.trim() || null,
            })
          }
          disabled={busy}
        >
          {busy ? 'Issuing…' : 'Confirm issue'}
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

function SignForm({
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  busy: boolean
  error: string | null
  onCancel: () => void
  onConfirm: (data: {
    accepted_by_name: string
    accepted_by_position?: string | null
    accepted_by_org?: string | null
  }) => void
}) {
  const [form, setForm] = useState({
    accepted_by_name: '',
    accepted_by_position: '',
    accepted_by_org: '',
  })
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }))

  return (
    <div className="mt-4 rounded-xl border border-brand/30 bg-label/50 p-4">
      <h3 className="mb-2 text-sm font-semibold text-ink">Sign acceptance</h3>
      <p className="mb-3 text-xs text-steel">
        Records the customer's Accepted By block (issued → signed).
      </p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Field label="Accepted by (name)" required>
          <input
            className={inputClass}
            value={form.accepted_by_name}
            onChange={set('accepted_by_name')}
            placeholder="Client Representative"
          />
        </Field>
        <Field label="Position">
          <input
            className={inputClass}
            value={form.accepted_by_position}
            onChange={set('accepted_by_position')}
            placeholder="Project Engineer"
          />
        </Field>
        <Field label="Organization">
          <input
            className={inputClass}
            value={form.accepted_by_org}
            onChange={set('accepted_by_org')}
            placeholder="ABC Steel Works"
          />
        </Field>
      </div>
      {error && <p className="mt-3 text-sm text-brand">{error}</p>}
      <div className="mt-3 flex gap-2">
        <Button
          onClick={() =>
            onConfirm({
              accepted_by_name: form.accepted_by_name.trim(),
              accepted_by_position: form.accepted_by_position.trim() || null,
              accepted_by_org: form.accepted_by_org.trim() || null,
            })
          }
          disabled={!form.accepted_by_name.trim() || busy}
        >
          {busy ? 'Signing…' : 'Confirm sign'}
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

function VoidForm({
  label,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  label: string
  busy: boolean
  error: string | null
  onCancel: () => void
  onConfirm: (reason: string) => void
}) {
  const [reason, setReason] = useState('')
  const valid = reason.trim().length >= 3
  return (
    <div className="mt-4 rounded-xl border border-brand/40 bg-brand-light/40 p-4">
      <h3 className="mb-2 text-sm font-semibold text-brand">Void {label}</h3>
      <p className="mb-3 text-xs text-steel">
        The certificate is retained and marked void — never deleted. A reason is required.
      </p>
      <Field label="Reason" required>
        <textarea
          className={`${inputClass} min-h-[60px]`}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Why is this certificate being voided?"
        />
      </Field>
      {error && <p className="mt-3 text-sm text-brand">{error}</p>}
      <div className="mt-3 flex gap-2">
        <Button variant="danger" onClick={() => onConfirm(reason.trim())} disabled={!valid || busy}>
          {busy ? 'Voiding…' : 'Confirm void'}
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </div>
  )
}
