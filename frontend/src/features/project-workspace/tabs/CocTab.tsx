/**
 * COC tab (workspace /projects/:id/coc).
 *
 * Project-filtered certificate list → detail panel that renders the real
 * 3-page CocDocument preview, plus a draft editor with photo uploads:
 * scope rows take Before/After photos, Annex A takes facility/installation
 * photos (multipart POST /media → media_id stored on the draft, resolved to
 * signed URLs by MediaThumb).
 *
 * State machine mirrors the backend: draft is editable (full replacement via
 * PUT), issue freezes the client + dates, sign records the verifier block,
 * void (with reason) is the only post-issue mutation. Drafts may enter the bin
 * (soft delete, restorable); issued/signed/void are never deleted.
 */
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useOutletContext } from 'react-router-dom'
import { api, ApiError } from '../../../shared/lib/api'
import { formatDate } from '../../../shared/lib/formatters'
import { getPreferences } from '../../../shared/lib/preferences'
import { ConfirmDialog } from '../../../shared/ui/ConfirmDialog'
import { DataTable, type Column } from '../../../shared/ui/DataTable'
import { Chip, FilterChip, PanelHead, StatTile } from '../../../shared/ui/Panel'
import { Badge, StatusBadge } from '../../../shared/ui/StatusBadge'
import { Button, Field, inputClass } from '../../../shared/ui/form-controls'
import {
  useCreateCocApiV1CertificatesCocPost,
  useDeleteCocApiV1CertificatesCocCocIdDelete,
  useGetCocApiV1CertificatesCocCocIdGet,
  useIssueCocApiV1CertificatesCocCocIdIssuePost,
  useListCocsApiV1CertificatesCocGet,
  useSignCocApiV1CertificatesCocCocIdSignPost,
  useUpdateCocApiV1CertificatesCocCocIdPut,
  useVoidCocApiV1CertificatesCocCocIdVoidPost,
} from '../../../shared/api/generated/endpoints'
import type { CocListOut, CocOut, CocUpdate } from '../../../shared/api/generated/model'
import { useAuth } from '../../auth/auth'
import { can } from '../../auth/permissions'
import { CocDocument } from '../../coc/CocDocument'
import { CocPreviewFrame } from '../../coc/CocPreviewFrame'
import { CocOrientationControl } from '../../coc/CocOrientationControl'
import { cocPdfDownloadArgs } from '../../coc/coc-layout'
import type { CocOrientation } from '../../coc/types'
import { AnnexSectionEditor, PhotoCell } from '../../coc/PhotoFields'
import { nextKey, usePhotoUpload, type AnnexDraft } from '../../coc/photo-upload'
import type { Project } from '../ProjectWorkspacePage'

const STATUSES = ['', 'draft', 'issued', 'signed', 'void'] as const
const TODAY = () => new Date().toISOString().slice(0, 10)

const ICON_COC = (
  <>
    <circle cx="12" cy="9" r="5.5" />
    <path d="m8.5 13.5-1.5 7.5 5-2.5 5 2.5-1.5-7.5" />
  </>
)

function msg(err: unknown): string | null {
  if (err instanceof ApiError) return err.message
  if (err instanceof Error) return err.message
  return null
}

interface RowDraft {
  key: string
  description: string
  remarks: string
  before_photo_id: string | null
  after_photo_id: string | null
}

export function CocTab() {
  const { project } = useOutletContext<{ project: Project }>()
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [statusFilter, setStatusFilter] = useState<string>('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)

  const canWrite = can(user?.role, 'certificate.write')
  const canIssue = can(user?.role, 'certificate.issue')

  const { data: listRes, isLoading, error: listError } = useListCocsApiV1CertificatesCocGet(
    { project_id: project.id, limit: 500 },
    { query: { queryKey: ['cocs', 'tab', project.id] } },
  )
  const allRows: CocListOut[] = listRes?.status === 200 ? listRes.data : []
  const rows = statusFilter ? allRows.filter((c) => c.status === statusFilter) : allRows
  const counts = new Map<string, number>()
  for (const c of allRows) counts.set(c.status, (counts.get(c.status) ?? 0) + 1)

  const { data: detailRes } = useGetCocApiV1CertificatesCocCocIdGet(selectedId ?? '', {
    query: {
      queryKey: ['coc', selectedId],
      enabled: Boolean(selectedId),
    },
  })
  const detail = detailRes?.status === 200 ? detailRes.data : undefined

  const create = useCreateCocApiV1CertificatesCocPost({
    mutation: {
      onSuccess: (r) => {
        if (r.status !== 201) return
        void queryClient.invalidateQueries({ queryKey: ['cocs'] })
        setSelectedId(r.data.id)
        setEditing(true)
      },
    },
  })
  const createError = msg(create.error)

  const columns: Column<CocListOut>[] = [
    {
      key: 'coc_no',
      header: 'COC No.',
      sortValue: (c) => c.coc_no,
      render: (c) => <span className="font-mono text-xs font-semibold text-brand">{c.coc_no}</span>,
    },
    {
      key: 'subject',
      header: 'Subject',
      sortValue: (c) => c.subject,
      render: (c) => <span className="font-medium text-ink">{c.subject}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (c) => c.status,
      render: (c) => <StatusBadge status={c.status} />,
    },
    {
      key: 'issue',
      header: 'Issued',
      sortValue: (c) => c.issue_date ?? null,
      render: (c) => <span className="text-steel">{formatDate(c.issue_date)}</span>,
    },
    {
      key: 'created',
      header: 'Created',
      sortValue: (c) => c.created_at,
      render: (c) => <span className="text-steel">{formatDate(c.created_at)}</span>,
    },
  ]

  return (
    <div className="space-y-4">
      {/* Summary tiles */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Certificates" value={allRows.length} tone="red" delay={1} loading={isLoading} />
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
          icon={ICON_COC}
          title="COC register"
          right={
            <div className="flex flex-wrap items-center gap-2">
              {canWrite && (
                <span className="flex items-center gap-2">
                  {createError && <span className="text-xs text-brand">{createError}</span>}
                  <Button
                    onClick={() => create.mutate({ data: { project_id: project.id } })}
                    disabled={create.isPending}
                  >
                    {create.isPending ? 'Creating…' : '+ New COC'}
                  </Button>
                </span>
              )}
              <Chip>
                {rows.length} of {allRows.length}
              </Chip>
            </div>
          }
        />

        <div className="mt-3.5 flex flex-wrap gap-1.5">
          {STATUSES.map((s) => (
            <FilterChip
              key={s || 'all'}
              active={statusFilter === s}
              count={s ? counts.get(s) ?? 0 : allRows.length}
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
            rowKey={(c) => c.id}
            loading={isLoading}
            error={listError}
            onRowClick={(c) => {
              setSelectedId(c.id)
              setEditing(false)
            }}
            emptyMessage="No certificates match the current filter."
          />
        </div>
      </div>

      {detail && (
        <CocDetail
          key={detail.id}
          coc={detail}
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

/* ------------------------------------------------------------------ detail */

function CocDetail({
  coc,
  editing,
  onEditingChange,
  onBinned,
  canWrite,
  canIssue,
}: {
  coc: CocOut
  editing: boolean
  onEditingChange: (v: boolean) => void
  onBinned: () => void
  canWrite: boolean
  canIssue: boolean
}) {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [dialog, setDialog] = useState<'issue' | 'sign' | 'void' | null>(null)
  const [confirmingBin, setConfirmingBin] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [orientation, setOrientation] = useState<CocOrientation>(
    () => getPreferences(user?.id).defaultCocOrientation,
  )

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['cocs'] })
    void queryClient.invalidateQueries({ queryKey: ['coc', coc.id] })
  }

  const issue = useIssueCocApiV1CertificatesCocCocIdIssuePost({
    mutation: {
      onSuccess: (r) => {
        if (r.status === 200) {
          setDialog(null)
          refresh()
        }
      },
    },
  })
  const sign = useSignCocApiV1CertificatesCocCocIdSignPost({
    mutation: {
      onSuccess: (r) => {
        if (r.status === 200) {
          setDialog(null)
          refresh()
        }
      },
    },
  })
  const voidCoc = useVoidCocApiV1CertificatesCocCocIdVoidPost({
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
  const bin = useDeleteCocApiV1CertificatesCocCocIdDelete({
    mutation: {
      onSuccess: (r) => {
        if (r.status !== 204) return
        refresh()
        void queryClient.invalidateQueries({ queryKey: ['bin'] })
        onBinned()
      },
    },
  })
  const actions = [issue, sign, voidCoc, bin]
  const pending = actions.some((a) => a.isPending)
  const failure = actions.map((a) => msg(a.error)).find((m) => m) ?? null

  const isDraft = coc.status === 'draft'
  const isIssued = coc.status === 'issued'
  const canVoid = isDraft || isIssued || coc.status === 'signed'

  const downloadPdf = async () => {
    setDownloading(true)
    try {
      const [path, filename] = cocPdfDownloadArgs(coc.id, coc.coc_no, orientation)
      await api.download(path, filename)
    } catch (e) {
      window.alert(msg(e) ?? 'PDF download failed.')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="rounded border border-line bg-white p-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-mono text-base font-semibold text-ink">{coc.coc_no}</h2>
            <StatusBadge status={coc.status} />
            {coc.client_name_snapshot && <Badge tone="blue">client snapshotted</Badge>}
          </div>
          <p className="mt-1 text-xs text-steel">
            {coc.subject} · PO {coc.po_number || '—'} · Issue {formatDate(coc.issue_date)} ·
            Completion {formatDate(coc.completion_date)}
            {coc.verified_by_name ? ` · Verified by ${coc.verified_by_name}` : ''}
            {coc.issued_at ? ` · Issued ${formatDate(coc.issued_at)}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CocOrientationControl value={orientation} onChange={setOrientation} />
          <Button variant="secondary" onClick={() => window.print()}>
            Print
          </Button>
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

      {coc.void_reason && (
        <p className="mt-2 rounded border border-brand/30 bg-brand-light px-3 py-1.5 text-xs text-brand">
          Voided {formatDate(coc.voided_at)} — {coc.void_reason}
        </p>
      )}
      {failure && <p className="mt-2 text-sm text-brand">{failure}</p>}

      {/* Dialogs */}
      {dialog === 'issue' && (
        <IssueForm
          coc={coc}
          busy={issue.isPending}
          error={msg(issue.error)}
          onCancel={() => setDialog(null)}
          onConfirm={(data) => issue.mutate({ cocId: coc.id, data })}
        />
      )}
      {dialog === 'sign' && (
        <SignForm
          busy={sign.isPending}
          error={msg(sign.error)}
          onCancel={() => setDialog(null)}
          onConfirm={(data) => sign.mutate({ cocId: coc.id, data })}
        />
      )}
      {dialog === 'void' && (
        <VoidForm
          label={coc.coc_no}
          busy={voidCoc.isPending}
          error={msg(voidCoc.error)}
          onCancel={() => setDialog(null)}
          onConfirm={(reason) => voidCoc.mutate({ cocId: coc.id, data: { reason } })}
        />
      )}

      {/* Body: editor for drafts, certificate preview otherwise */}
      {editing && isDraft ? (
        <CocEditor coc={coc} onCancel={() => onEditingChange(false)} onSaved={refresh} />
      ) : (
        <CocPreviewFrame orientation={orientation} className="mt-4">
          <CocDocument coc={coc} orientation={orientation} />
        </CocPreviewFrame>
      )}

      {/* Move to bin — confirmed, then the certificate leaves the register */}
      <ConfirmDialog
        open={confirmingBin}
        title={`Move ${coc.coc_no} to the bin?`}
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
        onConfirm={() => bin.mutate({ cocId: coc.id })}
        onCancel={() => {
          setConfirmingBin(false)
          bin.reset()
        }}
      />
    </div>
  )
}

/* ------------------------------------------------------------------ editor */

function CocEditor({
  coc,
  onCancel,
  onSaved,
}: {
  coc: CocOut
  onCancel: () => void
  onSaved: () => void
}) {
  const [subject, setSubject] = useState(coc.subject)
  const [poNumber, setPoNumber] = useState(coc.po_number ?? '')
  const [issueDate, setIssueDate] = useState(coc.issue_date ?? '')
  const [completionDate, setCompletionDate] = useState(coc.completion_date ?? '')
  const [certText, setCertText] = useState(coc.certification_text ?? '')
  const [rows, setRows] = useState<RowDraft[]>(() => {
    const existing = (coc.scope_rows ?? []).map((r) => ({
      key: nextKey(),
      description: r.description,
      remarks: r.remarks ?? '',
      before_photo_id: r.before_photo_id ?? null,
      after_photo_id: r.after_photo_id ?? null,
    }))
    return existing.length > 0
      ? existing
      : [{ key: nextKey(), description: '', remarks: '', before_photo_id: null, after_photo_id: null }]
  })
  const [annex, setAnnex] = useState<AnnexDraft[]>(() =>
    (coc.annex_photos ?? []).map((p) => ({
      key: nextKey(),
      section: p.section === 'facility' ? 'facility' : 'installation',
      media_id: p.media_id,
    })),
  )
  // mediaId → freshly uploaded signed URL (skips a refetch in MediaThumb)
  const { doUpload, uploadedUrls, pendingCell, error: uploadError } = usePhotoUpload()

  const save = useUpdateCocApiV1CertificatesCocCocIdPut({
    mutation: {
      onSuccess: (r) => {
        if (r.status === 200) onSaved()
      },
    },
  })

  const valid =
    subject.trim().length > 0 &&
    rows.length > 0 &&
    rows.every((r) => r.description.trim().length > 0)

  const setRow = (key: string, patch: Partial<RowDraft>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  const submit = () => {
    if (!valid || save.isPending) return
    const payload: CocUpdate = {
      subject: subject.trim(),
      po_number: poNumber.trim() || null,
      issue_date: issueDate || null,
      completion_date: completionDate || null,
      certification_text: certText.trim() || null,
      scope_rows: rows.map((r, i) => ({
        line_no: i + 1,
        description: r.description.trim(),
        before_photo_id: r.before_photo_id,
        after_photo_id: r.after_photo_id,
        remarks: r.remarks.trim() || null,
      })),
      annex_photos: annex.map((a, i) => ({
        section: a.section,
        media_id: a.media_id,
        sort_order: i,
      })),
    }
    save.mutate({ cocId: coc.id, data: payload })
  }

  const saveError = msg(save.error)

  return (
    <div className="mt-4 space-y-4 rounded border border-dashed border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">Edit draft — {coc.coc_no}</h3>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={save.isPending}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!valid || save.isPending}>
            {save.isPending ? 'Saving…' : 'Save draft'}
          </Button>
        </div>
      </div>

      {/* Header fields */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Field label="Subject" required>
          <input
            className={inputClass}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            required
          />
        </Field>
        <Field label="PO Number">
          <input
            className={inputClass}
            value={poNumber}
            onChange={(e) => setPoNumber(e.target.value)}
            placeholder="Reference PO No."
          />
        </Field>
        <Field label="Issue Date">
          <input
            type="date"
            className={inputClass}
            value={issueDate}
            onChange={(e) => setIssueDate(e.target.value)}
          />
        </Field>
        <Field label="Completion Date">
          <input
            type="date"
            className={inputClass}
            value={completionDate}
            onChange={(e) => setCompletionDate(e.target.value)}
          />
        </Field>
      </div>
      <Field label="Certification Text">
        <textarea
          className={`${inputClass} min-h-[70px]`}
          value={certText}
          onChange={(e) => setCertText(e.target.value)}
          placeholder="Optional — appended after the standard certification paragraph."
        />
      </Field>

      {/* Scope rows with before/after photos */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h4 className="text-sm font-semibold text-ink">Scope of Work</h4>
          <Button
            variant="secondary"
            onClick={() =>
              setRows((rs) => [
                ...rs,
                {
                  key: nextKey(),
                  description: '',
                  remarks: '',
                  before_photo_id: null,
                  after_photo_id: null,
                },
              ])
            }
          >
            + Add row
          </Button>
        </div>
        <div className="space-y-3">
          {rows.map((row, idx) => (
            <div
              key={row.key}
              className="grid grid-cols-1 gap-3 rounded border border-line p-3 lg:grid-cols-[1fr_150px_150px_1fr_36px]"
            >
              <Field label={`Row ${idx + 1} — description`} required>
                <input
                  className={inputClass}
                  value={row.description}
                  onChange={(e) => setRow(row.key, { description: e.target.value })}
                  placeholder="Work description"
                />
              </Field>
              <PhotoCell
                label="Before"
                mediaId={row.before_photo_id}
                url={row.before_photo_id ? uploadedUrls[row.before_photo_id] : undefined}
                pending={pendingCell === `before:${row.key}`}
                onPick={(file) =>
                  doUpload(`before:${row.key}`, file, (m) =>
                    setRow(row.key, { before_photo_id: m.id }),
                  )
                }
                onClear={() => setRow(row.key, { before_photo_id: null })}
              />
              <PhotoCell
                label="After"
                mediaId={row.after_photo_id}
                url={row.after_photo_id ? uploadedUrls[row.after_photo_id] : undefined}
                pending={pendingCell === `after:${row.key}`}
                onPick={(file) =>
                  doUpload(`after:${row.key}`, file, (m) =>
                    setRow(row.key, { after_photo_id: m.id }),
                  )
                }
                onClear={() => setRow(row.key, { after_photo_id: null })}
              />
              <Field label="Remarks">
                <input
                  className={inputClass}
                  value={row.remarks}
                  onChange={(e) => setRow(row.key, { remarks: e.target.value })}
                  placeholder="Optional"
                />
              </Field>
              <div className="flex items-end justify-center pb-1">
                <button
                  onClick={() => setRows((rs) => rs.filter((r) => r.key !== row.key))}
                  disabled={rows.length === 1}
                  className="rounded border border-brand/40 px-2 py-1 text-brand hover:bg-brand-light disabled:opacity-30"
                  title="Remove row"
                >
                  ×
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Annex A photos */}
      <div>
        <h4 className="mb-2 text-sm font-semibold text-ink">Annex A — Photo Documentation</h4>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {(['facility', 'installation'] as const).map((section) => (
            <AnnexSectionEditor
              key={section}
              title={section === 'facility' ? 'Facility / Area Photos' : 'Installation Photos'}
              photos={annex.filter((a) => a.section === section)}
              uploadedUrls={uploadedUrls}
              pending={pendingCell === `annex:${section}`}
              onPick={(file) =>
                doUpload(`annex:${section}`, file, (m) =>
                  setAnnex((as) => [
                    ...as,
                    { key: nextKey(), section, media_id: m.id },
                  ]),
                )
              }
              onRemove={(key) => setAnnex((as) => as.filter((a) => a.key !== key))}
            />
          ))}
        </div>
      </div>

      {(uploadError || saveError) && (
        <p className="text-sm text-brand">{uploadError ?? saveError}</p>
      )}
      <p className="text-xs text-steel">
        Photos upload immediately (max 20 MB, JPG/PNG/GIF/WEBP); they attach to the draft when you
        save. Issue snapshots the client and locks the certificate.
      </p>
    </div>
  )
}

/* ---------------------------------------------------------------- dialogs */

function IssueForm({
  coc,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  coc: CocOut
  busy: boolean
  error: string | null
  onCancel: () => void
  onConfirm: (data: { issue_date?: string | null; completion_date?: string | null }) => void
}) {
  const [issueDate, setIssueDate] = useState(coc.issue_date ?? TODAY())
  const [completionDate, setCompletionDate] = useState(coc.completion_date ?? '')
  return (
    <div className="mt-4 rounded border border-brand/30 bg-label/50 p-4">
      <h3 className="mb-2 text-sm font-semibold text-ink">Issue {coc.coc_no}</h3>
      <p className="mb-3 text-xs text-steel">
        Freezes the client snapshot and dates — no further edits after issuing.
      </p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Field label="Issue date">
          <input
            type="date"
            className={inputClass}
            value={issueDate}
            onChange={(e) => setIssueDate(e.target.value)}
          />
        </Field>
        <Field label="Completion date">
          <input
            type="date"
            className={inputClass}
            value={completionDate}
            onChange={(e) => setCompletionDate(e.target.value)}
          />
        </Field>
      </div>
      {error && <p className="mt-2 text-sm text-brand">{error}</p>}
      <div className="mt-3 flex gap-2">
        <Button
          onClick={() =>
            onConfirm({
              issue_date: issueDate || null,
              completion_date: completionDate || null,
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
  onConfirm: (data: { verified_by_name: string; verified_by_position?: string | null }) => void
}) {
  const [name, setName] = useState('')
  const [position, setPosition] = useState('')
  return (
    <div className="mt-4 rounded border border-brand/30 bg-label/50 p-4">
      <h3 className="mb-2 text-sm font-semibold text-ink">Sign certificate</h3>
      <p className="mb-3 text-xs text-steel">Records the verifier block (issued → signed).</p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Field label="Verified by (name)" required>
          <input
            className={inputClass}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Client Representative"
          />
        </Field>
        <Field label="Position">
          <input
            className={inputClass}
            value={position}
            onChange={(e) => setPosition(e.target.value)}
            placeholder="Project Engineer"
          />
        </Field>
      </div>
      {error && <p className="mt-2 text-sm text-brand">{error}</p>}
      <div className="mt-3 flex gap-2">
        <Button
          onClick={() =>
            onConfirm({
              verified_by_name: name.trim(),
              verified_by_position: position.trim() || null,
            })
          }
          disabled={!name.trim() || busy}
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
    <div className="mt-4 rounded border border-brand/40 bg-brand-light/40 p-4">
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
      {error && <p className="mt-2 text-sm text-brand">{error}</p>}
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
