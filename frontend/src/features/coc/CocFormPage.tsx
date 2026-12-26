import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { listProjectsApiV1ProjectsGet } from '../../shared/api/generated/endpoints'
import { api, ApiError } from '../../shared/lib/api'
import { fetchAllPages } from '../../shared/lib/fetch-all'
import { PageBanner } from '../../shared/ui/PageBanner'
import { Chip, PanelHead } from '../../shared/ui/Panel'
import { Button, Field, inputClass } from '../../shared/ui/form-controls'
import { AnnexSectionEditor, PhotoCell } from './PhotoFields'
import { nextKey, usePhotoUpload, type AnnexSection } from './photo-upload'
import {
  defaultCertificationText,
  emptyCocForm,
  type Coc,
  type CocFormValues,
} from './types'

interface ProjectOption {
  id: string
  project_code: string
  subject: string
  po_number: string | null
}

interface CocFormPageProps {
  mode: 'create' | 'edit'
}

const ICON_STAMP = (
  <>
    <path d="M9 11V7.5a3 3 0 0 1 6 0V11" />
    <rect x="4" y="11" width="16" height="7" rx="2" />
    <path d="M4 18h16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z" />
  </>
)
const ICON_LIST = (
  <>
    <path d="M9 6h11M9 12h11M9 18h11" />
    <path d="m3.5 6 1.2 1.2L7 4.8M3.5 12l1.2 1.2L7 10.8M3.5 18l1.2 1.2L7 16.8" />
  </>
)
const ICON_CAMERA = (
  <>
    <path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" />
    <circle cx="12" cy="13" r="3.5" />
  </>
)

function toInitialValues(existing: Coc | undefined): CocFormValues {
  if (!existing) return emptyCocForm()
  return {
    project_id: existing.project_id,
    subject: existing.subject,
    po_number: existing.po_number ?? '',
    issue_date: existing.issue_date ?? '',
    completion_date: existing.completion_date ?? '',
    certification_text: existing.certification_text ?? '',
    scope_rows: (existing.scope_rows ?? []).map((r) => ({
      line_no: r.line_no,
      description: r.description,
      remarks: r.remarks ?? '',
      before_photo_id: r.before_photo_id ?? null,
      after_photo_id: r.after_photo_id ?? null,
    })),
    annex_photos: (existing.annex_photos ?? []).map((p) => ({
      key: nextKey(),
      section: p.section === 'facility' ? 'facility' : 'installation',
      media_id: p.media_id,
    })),
  }
}

export function CocFormPage({ mode }: CocFormPageProps) {
  const { id } = useParams<{ id: string }>()
  // Zero-truncation (audit C2): the dropdown lists every project, not just
  // the first capped page — an unlisted project would be unselectable.
  const { data: projects = [] } = useQuery({
    queryKey: ['projects', 'options'],
    queryFn: () => fetchAllPages<ProjectOption>((p) => listProjectsApiV1ProjectsGet(p)),
  })

  const { data: existing, isLoading } = useQuery({
    queryKey: ['coc', id],
    queryFn: () => api.get<Coc>(`/certificates/coc/${id}`),
    enabled: mode === 'edit' && Boolean(id),
  })

  if (mode === 'edit' && (isLoading || !existing)) {
    return (
      <div className="tech-card anim-fade-up rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
        <div className="skeleton h-8 w-64 rounded-lg" />
        <div className="mt-5 space-y-3">
          <div className="skeleton h-10 w-full rounded" />
          <div className="skeleton h-10 w-full rounded" />
          <div className="skeleton h-28 w-full rounded" />
        </div>
      </div>
    )
  }

  return (
    <CocFormInner
      key={mode === 'edit' ? (existing?.id ?? id) : 'create'}
      mode={mode}
      id={id}
      projects={projects}
      existing={existing}
    />
  )
}

function CocFormInner({
  mode,
  id,
  projects,
  existing,
}: {
  mode: 'create' | 'edit'
  id?: string
  projects: ProjectOption[]
  existing?: Coc
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [values, setValues] = useState<CocFormValues>(() => toInitialValues(existing))
  const { doUpload, uploadedUrls, pendingCell, error: uploadError } = usePhotoUpload()

  const set = <K extends keyof CocFormValues>(key: K, val: CocFormValues[K]) =>
    setValues((v) => ({ ...v, [key]: val }))

  const handleProjectChange = (projectId: string) => {
    const p = mode === 'create' ? projects.find((x) => x.id === projectId) : undefined
    setValues((v) => ({
      ...v,
      project_id: projectId,
      subject: p && !v.subject ? p.subject : v.subject,
      po_number: p && !v.po_number ? (p.po_number ?? '') : v.po_number,
    }))
  }

  const updateRow = (idx: number, patch: Partial<CocFormValues['scope_rows'][number]>) =>
    setValues((v) => ({
      ...v,
      scope_rows: v.scope_rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)),
    }))

  const addRow = () =>
    setValues((v) => ({
      ...v,
      scope_rows: [
        ...v.scope_rows,
        {
          line_no: v.scope_rows.length + 1,
          description: '',
          remarks: '',
          before_photo_id: null,
          after_photo_id: null,
        },
      ],
    }))

  const removeRow = (idx: number) =>
    setValues((v) => ({
      ...v,
      scope_rows: v.scope_rows
        .filter((_, i) => i !== idx)
        .map((r, i) => ({ ...r, line_no: i + 1 })),
    }))

  const addAnnex = (section: AnnexSection, mediaId: string) =>
    setValues((v) => ({
      ...v,
      annex_photos: [...v.annex_photos, { key: nextKey(), section, media_id: mediaId }],
    }))

  const removeAnnex = (key: string) =>
    setValues((v) => ({
      ...v,
      annex_photos: v.annex_photos.filter((a) => a.key !== key),
    }))

  const mutation = useMutation({
    mutationFn: () => {
      // project_id only exists on CocCreate — CocUpdate is extra="forbid".
      const payload = {
        ...(mode === 'create' ? { project_id: values.project_id } : {}),
        subject: values.subject.trim() || undefined,
        po_number: values.po_number.trim() || undefined,
        issue_date: values.issue_date || undefined,
        completion_date: values.completion_date || undefined,
        certification_text: values.certification_text.trim() || undefined,
        scope_rows: values.scope_rows.map((r, i) => ({
          line_no: i + 1,
          description: r.description.trim(),
          before_photo_id: r.before_photo_id ?? undefined,
          after_photo_id: r.after_photo_id ?? undefined,
          remarks: r.remarks.trim() || undefined,
        })),
        annex_photos: values.annex_photos.map((a, i) => ({
          section: a.section,
          media_id: a.media_id,
          sort_order: i,
        })),
      }
      if (mode === 'create') return api.post<Coc>('/certificates/coc', payload)
      return api.put<Coc>(`/certificates/coc/${id}`, payload)
    },
    onSuccess: (coc) => {
      queryClient.invalidateQueries({ queryKey: ['cocs'] })
      queryClient.invalidateQueries({ queryKey: ['coc', id] })
      navigate(`/certificates/coc/${coc.id}`)
    },
  })

  const valid =
    Boolean(values.project_id) &&
    values.scope_rows.length > 0 &&
    values.scope_rows.every((r) => r.description.trim().length > 0)

  const uploading = pendingCell !== null
  const photoCount =
    values.annex_photos.length +
    values.scope_rows.reduce(
      (n, r) => n + (r.before_photo_id ? 1 : 0) + (r.after_photo_id ? 1 : 0),
      0,
    )

  const error =
    (mutation.error instanceof ApiError ? mutation.error.message : null) ?? uploadError

  return (
    <div>
      <PageBanner
        icon={ICON_STAMP}
        title={
          mode === 'create' ? (
            'New Certificate of Completion'
          ) : (
            <>
              Edit <span className="font-mono">{existing?.coc_no ?? ''}</span>
            </>
          )
        }
        subtitle="Fill in the certificate details, scope of work and photos. Issue it from the view page to snapshot the client."
        stats={[
          { label: 'Scope rows', value: values.scope_rows.length },
          { label: 'Photos', value: photoCount },
          { label: 'Mode', value: mode === 'create' ? 'Create' : 'Edit' },
        ]}
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => navigate(-1)}>
              Cancel
            </Button>
            <Button
              onClick={() => mutation.mutate()}
              disabled={!valid || mutation.isPending || uploading}
            >
              {mutation.isPending
                ? 'Saving…'
                : mode === 'create'
                  ? 'Create COC'
                  : 'Save changes'}
            </Button>
          </div>
        }
      />

      <form
        className="tech-card anim-fade-up delay-2 mt-3 rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:mt-4 sm:rounded-2xl sm:p-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (valid && !mutation.isPending && !uploading) mutation.mutate()
        }}
      >
        <PanelHead
          icon={ICON_STAMP}
          title="Certificate details"
          right={
            <Chip>
              {mode === 'create' ? 'saves as draft' : `editing · ${existing?.coc_no ?? ''}`}
            </Chip>
          }
        />

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <Field label="Project" required>
            <select
              className={inputClass}
              value={values.project_id}
              onChange={(e) => handleProjectChange(e.target.value)}
              disabled={mode === 'edit'}
              required
            >
              <option value="">Select project…</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.project_code} — {p.subject}
                </option>
              ))}
            </select>
          </Field>
          <Field label="PO Number">
            <input
              className={inputClass}
              value={values.po_number}
              onChange={(e) => set('po_number', e.target.value)}
              placeholder="Reference PO No."
            />
          </Field>
          <Field label="Subject" required>
            <input
              className={inputClass}
              value={values.subject}
              onChange={(e) => set('subject', e.target.value)}
              placeholder="Project / Subject"
              required
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Issue Date">
              <input
                type="date"
                className={inputClass}
                value={values.issue_date}
                onChange={(e) => set('issue_date', e.target.value)}
              />
            </Field>
            <Field label="Completion Date">
              <input
                type="date"
                className={inputClass}
                value={values.completion_date}
                onChange={(e) => set('completion_date', e.target.value)}
              />
            </Field>
          </div>
        </div>

        <div className="mt-4">
          <Field label="Certification Text">
            <textarea
              className={`${inputClass} min-h-[80px]`}
              value={values.certification_text}
              onChange={(e) => set('certification_text', e.target.value)}
              placeholder="Optional — extra sentence(s) appended after the standard certification paragraph."
            />
            <button
              type="button"
              onClick={() =>
                set(
                  'certification_text',
                  defaultCertificationText(values.subject, values.completion_date),
                )
              }
              className="mt-1 inline-flex min-h-[24px] items-center text-xs font-medium text-brand hover:underline"
            >
              Use standard wording
            </button>
          </Field>
        </div>

        <div className="mt-5 border-t border-line/60 pt-4">
          <PanelHead
            icon={ICON_LIST}
            title="Scope of work"
            right={
              <span className="flex items-center gap-2">
                <Chip>{values.scope_rows.length} rows</Chip>
                <Button variant="secondary" onClick={addRow}>
                  + Add row
                </Button>
              </span>
            }
          />
          <div className="mt-3 space-y-3">
            {values.scope_rows.map((row, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-line/70 bg-label/40 p-3 transition-colors"
              >
                <div className="flex items-center gap-2">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-white font-mono text-xs font-bold text-steel">
                    {idx + 1}
                  </div>
                  <input
                    className={`${inputClass} flex-1`}
                    placeholder="Work Description"
                    value={row.description}
                    onChange={(e) => updateRow(idx, { description: e.target.value })}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => removeRow(idx)}
                    disabled={values.scope_rows.length === 1}
                    className="h-9 w-9 shrink-0 rounded-lg border border-brand/40 text-brand transition-colors hover:bg-brand-light disabled:opacity-30"
                    title="Remove row"
                  >
                    ×
                  </button>
                </div>
                <div className="mt-3 flex flex-wrap items-end gap-4 pl-11">
                  <PhotoCell
                    label="Before"
                    mediaId={row.before_photo_id}
                    url={row.before_photo_id ? uploadedUrls[row.before_photo_id] : undefined}
                    pending={pendingCell === `before:${idx}`}
                    onPick={(file) =>
                      doUpload(`before:${idx}`, file, (m) =>
                        updateRow(idx, { before_photo_id: m.id }),
                      )
                    }
                    onClear={() => updateRow(idx, { before_photo_id: null })}
                  />
                  <PhotoCell
                    label="After"
                    mediaId={row.after_photo_id}
                    url={row.after_photo_id ? uploadedUrls[row.after_photo_id] : undefined}
                    pending={pendingCell === `after:${idx}`}
                    onPick={(file) =>
                      doUpload(`after:${idx}`, file, (m) =>
                        updateRow(idx, { after_photo_id: m.id }),
                      )
                    }
                    onClear={() => updateRow(idx, { after_photo_id: null })}
                  />
                  <label className="min-w-[10rem] flex-1">
                    <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-steel">
                      Remarks
                    </span>
                    <input
                      className={inputClass}
                      placeholder="Optional"
                      value={row.remarks}
                      onChange={(e) => updateRow(idx, { remarks: e.target.value })}
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-5 border-t border-line/60 pt-4">
          <PanelHead
            icon={ICON_CAMERA}
            title="Annex A — photo documentation"
            right={<Chip>{values.annex_photos.length} photos</Chip>}
          />
          <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
            <AnnexSectionEditor
              title="Facility / Area Photos"
              photos={values.annex_photos.filter((a) => a.section === 'facility')}
              uploadedUrls={uploadedUrls}
              pending={pendingCell === 'annex:facility'}
              onPick={(file) =>
                doUpload('annex:facility', file, (m) => addAnnex('facility', m.id))
              }
              onRemove={removeAnnex}
            />
            <AnnexSectionEditor
              title="Installation Photos"
              photos={values.annex_photos.filter((a) => a.section === 'installation')}
              uploadedUrls={uploadedUrls}
              pending={pendingCell === 'annex:installation'}
              onPick={(file) =>
                doUpload('annex:installation', file, (m) => addAnnex('installation', m.id))
              }
              onRemove={removeAnnex}
            />
          </div>
          <p className="mt-2 text-xs text-steel">
            Photos upload immediately (max 20 MB, JPG/PNG/GIF/WEBP) and attach to the certificate
            when you save.
          </p>
        </div>

        <div className="mt-5 flex items-center justify-between gap-3 border-t border-line/60 pt-4">
          <p className="text-xs text-steel">
            {uploading
              ? 'Uploading photo…'
              : valid
                ? 'Ready to save — certificate stays a draft until issued.'
                : 'Project and at least one scope row are required.'}
          </p>
          <Button type="submit" disabled={!valid || mutation.isPending || uploading}>
            {mutation.isPending ? 'Saving…' : mode === 'create' ? 'Create COC' : 'Save changes'}
          </Button>
        </div>
        {error && <p className="mt-2 text-sm font-medium text-brand">{error}</p>}
      </form>
    </div>
  )
}
