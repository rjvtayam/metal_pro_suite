import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate, useParams } from 'react-router-dom'
import { useState } from 'react'
import { api, ApiError } from '../../shared/lib/api'
import { formatDate } from '../../shared/lib/formatters'
import { getPreferences } from '../../shared/lib/preferences'
import { PageBanner } from '../../shared/ui/PageBanner'
import { Chip, PanelHead } from '../../shared/ui/Panel'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { Button, Field, inputClass } from '../../shared/ui/form-controls'
import { useAuth } from '../auth/auth'
import { can } from '../auth/permissions'
import { CocDocument } from './CocDocument'
import { CocPreviewFrame } from './CocPreviewFrame'
import { CocOrientationControl } from './CocOrientationControl'
import { cocPdfDownloadArgs } from './coc-layout'
import type { Coc, CocOrientation } from './types'

const ICON_AWARD = (
  <>
    <circle cx="12" cy="9" r="5.5" />
    <path d="M8.5 13.8 7 21l5-2.5L17 21l-1.5-7.2" />
  </>
)
const ICON_PEN = <path d="M4 20h4L18.5 9.5a2.12 2.12 0 0 0-3-3L5 17v3ZM14.5 6.5l3 3" />
const ICON_BAN = (
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="m6.5 6.5 11 11" />
  </>
)

export function CocViewPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const canWrite = can(user?.role, 'certificate.write')
  const canIssue = can(user?.role, 'certificate.issue')
  const [downloading, setDownloading] = useState(false)
  const [orientation, setOrientation] = useState<CocOrientation>(
    () => getPreferences(user?.id).defaultCocOrientation,
  )

  const { data: coc, isLoading } = useQuery({
    queryKey: ['coc', id],
    queryFn: () => api.get<Coc>(`/certificates/coc/${id}`),
    enabled: Boolean(id),
  })

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['coc', id] })
    queryClient.invalidateQueries({ queryKey: ['cocs'] })
  }

  const issueMutation = useMutation({
    mutationFn: () =>
      api.post<Coc>(`/certificates/coc/${id}/issue`, {
        issue_date: coc?.issue_date || undefined,
        completion_date: coc?.completion_date || undefined,
      }),
    onSuccess: invalidate,
  })

  const signMutation = useMutation({
    mutationFn: () =>
      api.post<Coc>(`/certificates/coc/${id}/sign`, {
        verified_by_name: verifiedName,
        verified_by_position: verifiedPosition || undefined,
      }),
    onSuccess: () => {
      setShowSign(false)
      invalidate()
    },
  })

  const voidMutation = useMutation({
    mutationFn: () => api.post<Coc>(`/certificates/coc/${id}/void`, { reason: voidReason }),
    onSuccess: () => {
      setShowVoid(false)
      invalidate()
    },
  })

  const [showSign, setShowSign] = useState(false)
  const [verifiedName, setVerifiedName] = useState('')
  const [verifiedPosition, setVerifiedPosition] = useState('')
  const [showVoid, setShowVoid] = useState(false)
  const [voidReason, setVoidReason] = useState('')

  if (isLoading || !coc) {
    return (
      <div className="tech-card anim-fade-up rounded-2xl border border-line/60 bg-white p-5 shadow-[0_1px_3px_rgba(15,15,20,0.06)]">
        <div className="skeleton h-8 w-48 rounded-lg" />
        <div className="mt-5 space-y-3">
          <div className="skeleton h-64 w-full rounded-xl" />
        </div>
      </div>
    )
  }

  const isDraft = coc.status === 'draft'
  const isIssued = coc.status === 'issued'
  const actionError =
    issueMutation.error instanceof ApiError
      ? issueMutation.error.message
      : signMutation.error instanceof ApiError
        ? signMutation.error.message
        : voidMutation.error instanceof ApiError
          ? voidMutation.error.message
          : null

  return (
    <div>
      <PageBanner
        icon={ICON_AWARD}
        title={<span className="font-mono">{coc.coc_no}</span>}
        subtitle={`${coc.subject} · issued ${formatDate(coc.issue_date)}`}
        stats={[
          { label: 'Scope rows', value: coc.scope_rows?.length ?? 0 },
          { label: 'Issued', value: formatDate(coc.issue_date) },
          { label: 'Created', value: formatDate(coc.created_at) },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={coc.status} />
            <CocOrientationControl value={orientation} onChange={setOrientation} />
            <Button
              variant="secondary"
              onClick={() => window.print()}
            >
              Print
            </Button>
            <Button
              variant="secondary"
              disabled={downloading}
              onClick={async () => {
                setDownloading(true)
                try {
                  const [path, filename] = cocPdfDownloadArgs(coc.id, coc.coc_no, orientation)
                  await api.download(path, filename)
                } finally {
                  setDownloading(false)
                }
              }}
            >
              {downloading ? 'Preparing…' : 'Download PDF'}
            </Button>
            {isDraft && canWrite && (
              <Button
                variant="secondary"
                onClick={() => navigate(`/certificates/coc/${coc.id}/edit`)}
              >
                Edit
              </Button>
            )}
            {isDraft && canIssue && (
              <Button
                onClick={() => issueMutation.mutate()}
                disabled={issueMutation.isPending}
              >
                {issueMutation.isPending ? 'Issuing…' : 'Issue'}
              </Button>
            )}
            {isIssued && canWrite && !showSign && (
              <Button onClick={() => setShowSign(true)}>Sign</Button>
            )}
            {(isDraft || isIssued || coc.status === 'signed') && canWrite && !showVoid && (
              <Button variant="danger" onClick={() => setShowVoid(true)}>
                Void
              </Button>
            )}
          </div>
        }
      />

      {actionError && (
        <div className="anim-fade mt-4 rounded-xl border border-brand/40 bg-brand-light px-3.5 py-2.5 text-sm font-medium text-brand">
          {actionError}
        </div>
      )}

      {showSign && (
        <div className="tech-card anim-rise mt-3 rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:mt-4 sm:rounded-2xl sm:p-5">
          <PanelHead
            icon={ICON_PEN}
            title="Sign certificate"
            right={<Chip>client representative</Chip>}
          />
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            <Field label="Verified By (Name)" required>
              <input
                className={inputClass}
                value={verifiedName}
                onChange={(e) => setVerifiedName(e.target.value)}
                placeholder="Client Representative"
                required
              />
            </Field>
            <Field label="Position">
              <input
                className={inputClass}
                value={verifiedPosition}
                onChange={(e) => setVerifiedPosition(e.target.value)}
                placeholder="Project Engineer"
              />
            </Field>
          </div>
          <div className="mt-4 flex gap-2">
            <Button
              onClick={() => signMutation.mutate()}
              disabled={!verifiedName.trim() || signMutation.isPending}
            >
              {signMutation.isPending ? 'Signing…' : 'Confirm sign'}
            </Button>
            <Button variant="secondary" onClick={() => setShowSign(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {showVoid && (
        <div className="tech-card anim-rise mt-3 rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:mt-4 sm:rounded-2xl sm:p-5">
          <PanelHead
            icon={ICON_BAN}
            title="Void certificate"
            right={<Chip className="text-brand">reason required</Chip>}
          />
          <div className="mt-4">
            <Field label="Reason" required>
              <textarea
                className={`${inputClass} min-h-[70px]`}
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="Why is this certificate being voided?"
                required
                minLength={3}
              />
            </Field>
          </div>
          <div className="mt-4 flex gap-2">
            <Button
              variant="danger"
              onClick={() => voidMutation.mutate()}
              disabled={voidReason.trim().length < 3 || voidMutation.isPending}
            >
              {voidMutation.isPending ? 'Voiding…' : 'Confirm void'}
            </Button>
            <Button variant="secondary" onClick={() => setShowVoid(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      <CocPreviewFrame orientation={orientation} className="anim-fade-up delay-2 mt-4">
        <CocDocument coc={coc} orientation={orientation} />
      </CocPreviewFrame>
    </div>
  )
}
