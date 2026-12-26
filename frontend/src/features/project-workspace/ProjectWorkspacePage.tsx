import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import {
  useGetProjectOverviewApiV1ProjectsProjectIdOverviewGet,
  useTransitionProjectApiV1ProjectsProjectIdStatusPatch,
  useUpdateProjectApiV1ProjectsProjectIdPatch,
  useUploadMediaApiV1MediaPost,
} from '../../shared/api/generated/endpoints'
import type {
  ProjectOut,
  ProjectOverviewOut,
  ProjectStatus,
  ProjectUpdate,
} from '../../shared/api/generated/model'
import { ApiError } from '../../shared/lib/api'
import { formatCurrency, formatDate } from '../../shared/lib/formatters'
import { centsToString, pctOfCents, toCents } from '../../shared/lib/money'
import { Chip, PanelHead } from '../../shared/ui/Panel'
import { Badge, StatusBadge } from '../../shared/ui/StatusBadge'
import { Button, Field, inputClass } from '../../shared/ui/form-controls'
import { MediaThumb } from '../coc/MediaThumb'
import { useAuth } from '../auth/auth'
import { can } from '../auth/permissions'
import { PHOTO_ACCEPT, photoFileError } from '../projects/project-photo'

export type Project = ProjectOut

const STAGES: Array<{ key: string; label: string }> = [
  { key: 'inquiry', label: 'Inquiry' },
  { key: 'quoting', label: 'Quoting' },
  { key: 'awarded', label: 'Awarded' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'completed', label: 'Completed' },
]

const TRANSITION_LABEL: Record<string, string> = {
  quoting: 'Move to Quoting',
  awarded: 'Mark Awarded',
  in_progress: 'Start Project',
  completed: 'Mark Completed',
  cancelled: 'Cancel Project',
}

const ICON_BUILDING = (
  <path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M9 7h2M9 11h2M9 15h2M16 11h2a2 2 0 0 1 2 2v8H4" />
)
const ICON_DOC = (
  <>
    <path d="M7 3h8l4 4v14H7V3Z" />
    <path d="M15 3v4h4M10 12h6M10 16h4" />
  </>
)
const ICON_MONEY = (
  <>
    <rect x="3" y="6" width="18" height="13" rx="2" />
    <path d="M3 10h18M16 14.5h2" />
  </>
)
const ICON_CLIPBOARD = (
  <>
    <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
    <rect x="9" y="3" width="6" height="4" rx="1" />
    <path d="M9 12h6M9 16h4" />
  </>
)
const ICON_IMAGE = (
  <>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <circle cx="9" cy="10" r="2" />
    <path d="m4 18 5-5 4 4 3-3 4 4" />
  </>
)

/** Empty/loading state inside the project photo frame. */
function PhotoPlaceholder({ label }: { label: string }) {
  return (
    <span className="flex h-full w-full flex-col items-center justify-center gap-2 px-6 text-center">
      <svg
        viewBox="0 0 24 24"
        className="h-7 w-7 text-steel/60"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <circle cx="9" cy="10" r="2" />
        <path d="m4 18 5-5 4 4 3-3 4 4" />
      </svg>
      <span className="text-xs font-medium leading-relaxed text-steel">{label}</span>
    </span>
  )
}

/**
 * /projects/:projectId — executive HUD workspace with lifecycle stepper,
 * live financial summary, and tabbed module navigation.
 */
export function ProjectWorkspacePage() {
  const { projectId } = useParams<{ projectId: string }>()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const role = user?.role ?? null
  const canWrite = can(role, 'project.write')
  const [confirmCancel, setConfirmCancel] = useState(false)

  const {
    data: res,
    isLoading,
    error,
    refetch,
  } = useGetProjectOverviewApiV1ProjectsProjectIdOverviewGet(projectId ?? '', {
    query: {
      queryKey: ['project', projectId, 'overview'],
      enabled: Boolean(projectId),
    },
  })
  const overview: ProjectOverviewOut | undefined = res?.status === 200 ? res.data : undefined
  const project = overview?.project

  const transitionMutation = useTransitionProjectApiV1ProjectsProjectIdStatusPatch({
    mutation: {
      onSuccess: () => {
        setConfirmCancel(false)
        void queryClient.invalidateQueries({ queryKey: ['project', projectId] })
        void queryClient.invalidateQueries({ queryKey: ['projects'] })
        void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      },
    },
  })

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="skeleton-dark h-40 rounded-2xl" />
        <div className="skeleton h-16 rounded-2xl" />
        <div className="skeleton h-64 rounded-2xl" />
      </div>
    )
  }

  if (error || !overview || !project) {
    return (
      <div className="tech-card flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line/60 bg-white p-6 text-sm shadow-sm">
        <span className="font-medium text-brand">
          Project not found or could not be loaded{res && res.status !== 200 ? ` (HTTP ${res.status})` : ''}.
        </span>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => void refetch()}>
            Retry
          </Button>
          <Button onClick={() => navigate('/projects')}>Back to Projects</Button>
        </div>
      </div>
    )
  }

  const nextPrimary = overview.allowed_transitions.find((st) => st !== 'cancelled')
  const canCancel = overview.allowed_transitions.includes('cancelled')
  const stageIdx = STAGES.findIndex((s) => s.key === project.status)

  const tabs = [
    { to: '', label: 'Overview', end: true, count: undefined },
    { to: 'quotation', label: 'Quotation', end: false, count: overview.quotations_count },
    { to: 'bom', label: 'BOM', end: false, count: overview.boms_count },
    { to: 'coc', label: 'COC', end: false, count: overview.cocs_count },
    { to: 'warranty', label: 'Warranty & Acceptance', end: false, count: overview.wacs_count },
    { to: 'billing', label: 'Billing', end: false, count: overview.billings_count },
  ]

  return (
    <div className="space-y-4">
      {/* ---------------------------------------- dark HUD project hero banner */}
      <section className="anim-fade-up relative overflow-hidden rounded-xl border border-white/10 bg-[#141519] px-3.5 py-3.5 text-white shadow-[0_14px_34px_-18px_rgba(15,15,20,0.68)] sm:rounded-2xl sm:px-6 sm:py-5">
        <div className="hero-grid absolute inset-0 opacity-65" aria-hidden />
        <div
          className="anim-gradient-pan absolute inset-0 bg-[radial-gradient(ellipse_at_88%_10%,rgb(179_20_27/0.32),transparent_56%)]"
          aria-hidden
        />
        <span
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#ef3b3f]/65 to-transparent"
          aria-hidden
        />

        <div className="relative">
          {/* Breadcrumb + actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Link
                to="/projects"
                className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.05] px-2.5 py-1 font-medium text-white/75 transition hover:bg-white/15 hover:text-white"
              >
                <span aria-hidden>←</span>
                Projects
              </Link>
              <span className="text-white/30">/</span>
              <Link
                to={`/clients?client_id=${overview.client.id}`}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-white/80 transition hover:border-white/25 hover:text-white"
              >
                <span className="font-mono text-[10px] font-bold text-white/55">
                  {overview.client.client_code}
                </span>
                <span className="font-semibold">{overview.client.name}</span>
              </Link>
            </div>

            {canWrite && (nextPrimary || canCancel) && (
              <div className="flex flex-wrap items-center gap-2">
                {nextPrimary && (
                  <button
                    type="button"
                    disabled={transitionMutation.isPending}
                    onClick={() =>
                      transitionMutation.mutate({
                        projectId: project.id,
                        data: { status: nextPrimary as ProjectStatus },
                      })
                    }
                    className="rounded-lg bg-brand px-3.5 py-1.5 text-xs font-bold text-white shadow-sm shadow-black/40 transition hover:bg-brand-dark disabled:opacity-50"
                  >
                    {transitionMutation.isPending
                      ? 'Updating…'
                      : TRANSITION_LABEL[nextPrimary] ?? nextPrimary}
                  </button>
                )}

                {canCancel && !confirmCancel && (
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(true)}
                    className="rounded-lg border border-white/15 bg-white/[0.05] px-3 py-1.5 text-xs font-semibold text-white/70 transition hover:border-rose-400/50 hover:bg-rose-500/15 hover:text-rose-200"
                  >
                    Cancel job
                  </button>
                )}

                {canCancel && confirmCancel && (
                  <div className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-xs">
                    <span className="font-semibold text-rose-200">Cancel this project?</span>
                    <button
                      type="button"
                      disabled={transitionMutation.isPending}
                      onClick={() =>
                        transitionMutation.mutate({
                          projectId: project.id,
                          data: { status: 'cancelled' },
                        })
                      }
                      className="rounded bg-rose-600 px-2 py-0.5 font-bold text-white hover:bg-rose-500"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmCancel(false)}
                      className="px-1.5 py-0.5 text-white/70 hover:text-white"
                    >
                      Keep
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {transitionMutation.error instanceof ApiError && (
            <p className="mt-2 text-xs font-medium text-rose-300">
              {transitionMutation.error.message}
            </p>
          )}

          {/* Main title + metadata + KPI strip */}
          <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md border border-white/15 bg-white/10 px-2.5 py-0.5 font-mono text-xs font-bold tracking-wider text-white">
                  {project.project_code}
                </span>
                <StatusBadge status={project.status} />
                {project.po_number && (
                  <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-white/70">
                    PO {project.po_number}
                  </span>
                )}
                {project.network_no && (
                  <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-white/70">
                    NET {project.network_no}
                  </span>
                )}
              </div>
              <h1 className="mt-1.5 text-base font-extrabold tracking-tight text-white sm:mt-2 sm:text-2xl">
                {project.subject}
              </h1>
              <p className="mt-1 text-xs text-white/60 sm:text-sm">
                {[
                  project.location || 'Location not set',
                  `Created ${formatDate(project.created_at)}`,
                ].join(' · ')}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:shrink-0">
              {[
                { label: 'Contract', value: formatCurrency(project.contract_amount) },
                { label: 'Billed (Net)', value: formatCurrency(overview.billed_amount) },
                { label: 'Collected', value: formatCurrency(overview.collected_amount) },
                { label: 'Open AR', value: formatCurrency(overview.outstanding_amount) },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2"
                >
                  <div className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-white/45">
                    {stat.label}
                  </div>
                  <div className="mt-1 font-mono text-sm font-extrabold tabular-nums text-white">
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* -------------------------------------- 5-stage visual lifecycle stepper */}
      <div className="tech-card rounded-xl border border-line/60 bg-white px-3.5 py-2.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:px-5 sm:py-3.5">
        {project.status === 'cancelled' ? (
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="font-semibold text-brand">
              This project was cancelled and is read-only for downstream billing.
            </span>
            <Badge tone="red">Terminal · Cancelled</Badge>
          </div>
        ) : (
          <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {STAGES.map((stage, idx) => {
              const done = stageIdx > idx || project.status === 'completed'
              const current = stageIdx === idx && project.status !== 'completed'
              return (
                <li
                  key={stage.key}
                  className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 transition ${
                    current
                      ? 'border-brand/40 bg-brand-light/60'
                      : done
                        ? 'border-emerald-200 bg-emerald-50/70'
                        : 'border-line/50 bg-label/30'
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold ${
                      current
                        ? 'bg-brand text-white shadow-sm'
                        : done
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white text-steel ring-1 ring-line'
                    }`}
                  >
                    {done ? '✓' : idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div
                      className={`truncate text-xs font-bold ${
                        current ? 'text-brand' : done ? 'text-emerald-800' : 'text-steel'
                      }`}
                    >
                      {stage.label}
                    </div>
                    <div className="truncate font-mono text-[9.5px] text-steel">
                      {stage.key === 'in_progress' && project.started_at
                        ? formatDate(project.started_at)
                        : stage.key === 'completed' && project.completion_date
                          ? formatDate(project.completion_date)
                          : current
                            ? 'Current stage'
                            : done
                              ? 'Done'
                              : 'Pending'}
                    </div>
                  </div>
                </li>
              )
            })}
          </ol>
        )}
      </div>

      {/* -------------------------------------------------- segmented tab bar */}
      <nav
        aria-label="Project workspace modules"
        className="flex flex-wrap items-center gap-1 rounded-xl border border-line/60 bg-white p-1 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-1.5"
      >
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) =>
              `inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition sm:text-[13px] ${
                isActive
                  ? 'bg-[#141519] text-white shadow-sm'
                  : 'text-steel hover:bg-label hover:text-ink'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`rounded-full px-1.5 py-px font-mono text-[10px] tabular-nums ${
                      isActive ? 'bg-white/20 text-white' : 'bg-label text-steel'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <Outlet context={{ project, overview, onNavigateTab: (t: string) => navigate(t) }} />
    </div>
  )
}

/** Overview tab — structured workflow readiness, job metadata editor, financials, and client snapshot. */
export function ProjectOverview() {
  const { project, overview, onNavigateTab } = useOutletContext<{
    project: Project
    overview: ProjectOverviewOut
    onNavigateTab: (tab: string) => void
  }>()
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const canWrite = can(user?.role, 'project.write')
  const [editing, setEditing] = useState(false)

  const updateMutation = useUpdateProjectApiV1ProjectsProjectIdPatch({
    mutation: {
      onSuccess: () => {
        setEditing(false)
        void queryClient.invalidateQueries({ queryKey: ['project', project.id] })
        void queryClient.invalidateQueries({ queryKey: ['projects'] })
        void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      },
    },
  })

  // --- display picture: upload then PATCH it onto the project ---------------
  const coverUpload = useUploadMediaApiV1MediaPost()
  const coverMutation = useUpdateProjectApiV1ProjectsProjectIdPatch({
    mutation: {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: ['project', project.id] })
        void queryClient.invalidateQueries({ queryKey: ['projects'] })
      },
    },
  })
  const [coverError, setCoverError] = useState<string | null>(null)
  const [coverUploading, setCoverUploading] = useState(false)

  async function replaceCover(file: File | undefined) {
    if (!file) return
    const problem = photoFileError(file)
    setCoverError(problem)
    if (problem) return

    setCoverUploading(true)
    try {
      const uploaded = await coverUpload.mutateAsync({ data: { file } })
      if (uploaded.status !== 201) throw new Error('upload failed')
      await coverMutation.mutateAsync({
        projectId: project.id,
        data: { cover_media_id: uploaded.data.id },
      })
      setCoverError(null)
    } catch (e) {
      setCoverError(e instanceof ApiError ? e.message : 'Upload failed — please try again.')
    } finally {
      setCoverUploading(false)
    }
  }

  const contractCents = toCents(project.contract_amount)
  const billedCents = toCents(overview.billed_amount)
  const collectedCents = toCents(overview.collected_amount)
  const outstandingCents = toCents(overview.outstanding_amount)
  const unbilledCents = toCents(overview.unbilled_amount)
  const billedPct = pctOfCents(billedCents, contractCents)
  const collectedPct = pctOfCents(collectedCents, billedCents)

  const moduleCards = [
    {
      tab: 'quotation',
      title: 'Quotation',
      metric: `${overview.quotations_count} ${overview.quotations_count === 1 ? 'quote' : 'quotes'}`,
      note: overview.latest_quotation_status
        ? `Latest: ${overview.latest_quotation_status}`
        : 'Create commercial proposal',
      ready: overview.latest_quotation_status === 'accepted',
    },
    {
      tab: 'bom',
      title: 'Bill of Materials',
      metric: `${overview.boms_count} BOMs`,
      note: `${overview.released_boms_count} released`,
      ready: overview.released_boms_count > 0,
    },
    {
      tab: 'coc',
      title: 'Certificate of Completion',
      metric: `${overview.cocs_count} COCs`,
      note: `${overview.signed_cocs_count} signed`,
      ready: overview.signed_cocs_count > 0,
    },
    {
      tab: 'warranty',
      title: 'Warranty & Acceptance',
      metric: `${overview.wacs_count} WACs`,
      note: `${overview.signed_wacs_count} signed`,
      ready: overview.signed_wacs_count > 0,
    },
    {
      tab: 'billing',
      title: 'Progress Billing',
      metric: `${overview.billings_count} billings`,
      note: `${overview.approved_billings_count} approved`,
      ready: overview.approved_billings_count > 0,
    },
  ]

  const client = overview.client
  const fullAddress = [
    client.address_line1,
    client.address_line2,
    client.city,
    client.region,
    client.postal_code,
  ]
    .filter(Boolean)
    .join(', ')

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* ----------------------------------------- left col: workflow + specs */}
      <div className="space-y-4 lg:col-span-7">
        {/* Workflow Readiness Cards */}
        <div className="tech-card rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
          <PanelHead
            icon={ICON_DOC}
            title="Workflow modules"
            subtitle="Jump directly into any module attached to this project"
          />

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {moduleCards.map((m) => (
              <button
                key={m.tab}
                type="button"
                onClick={() => onNavigateTab(m.tab)}
                className="group flex items-center justify-between gap-3 rounded-xl border border-line/60 bg-label/25 px-3.5 py-3 text-left transition hover:border-brand/50 hover:bg-brand-light/30"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-ink group-hover:text-brand">
                    {m.title}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[11px] text-steel">
                    {m.metric} · {m.note}
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                    m.ready
                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200'
                      : 'bg-white text-steel ring-1 ring-inset ring-line'
                  }`}
                >
                  {m.ready ? 'Ready' : 'Open →'}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Job Details & Inline Editor */}
        <div className="tech-card rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
          <PanelHead
            icon={ICON_CLIPBOARD}
            title="Job specifications & scope"
            subtitle="Reference numbers, schedule milestones, and internal notes"
            right={
              canWrite ? (
                <Button variant="secondary" onClick={() => setEditing((v) => !v)}>
                  {editing ? 'Cancel edit' : 'Edit details'}
                </Button>
              ) : undefined
            }
          />

          {editing ? (
            <EditProjectDetailsForm
              key={project.id}
              project={project}
              submitting={updateMutation.isPending}
              error={updateMutation.error instanceof ApiError ? updateMutation.error.message : null}
              onSubmit={(payload) =>
                updateMutation.mutate({ projectId: project.id, data: payload })
              }
              onCancel={() => setEditing(false)}
            />
          ) : (
            <div className="mt-4 space-y-4">
              <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[
                  ['Site location', project.location ?? '—'],
                  ['PO number', project.po_number ?? '—'],
                  ['Network no.', project.network_no ?? '—'],
                  ['Work started', formatDate(project.started_at)],
                  ['Completion date', formatDate(project.completion_date)],
                  ['Created', formatDate(project.created_at)],
                ].map(([label, val]) => (
                  <div
                    key={label}
                    className="rounded-xl border border-line/50 bg-label/25 px-3.5 py-2.5"
                  >
                    <dt className="font-mono text-[10px] font-bold uppercase tracking-wider text-steel">
                      {label}
                    </dt>
                    <dd className="mt-1 text-sm font-semibold text-ink">{val}</dd>
                  </div>
                ))}
              </dl>

              <div className="rounded-xl border border-line/50 bg-label/25 px-3.5 py-3">
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-steel">
                  Scope notes
                </div>
                <p className="mt-1 whitespace-pre-wrap text-sm text-ink">
                  {project.notes?.trim() || 'No project notes recorded yet.'}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ---------------------------------- right col: photo, finance, client */}
      <div className="space-y-4 lg:col-span-5">
        {/* Project Photo Card — same card shell/width as its neighbours */}
        <div className="tech-card rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
          <PanelHead
            icon={ICON_IMAGE}
            title="Project photo"
            subtitle="Display picture for this job"
            right={
              canWrite ? (
                <label
                  className={`cursor-pointer inline-flex min-h-[24px] items-center text-xs font-semibold text-brand hover:underline ${
                    coverUploading ? 'pointer-events-none opacity-50' : ''
                  }`}
                >
                  {coverUploading
                    ? 'Uploading…'
                    : project.cover_media_id
                      ? 'Change photo'
                      : 'Upload photo'}
                  <input
                    type="file"
                    accept={PHOTO_ACCEPT}
                    className="hidden"
                    onChange={(e) => void replaceCover(e.target.files?.[0])}
                  />
                </label>
              ) : undefined
            }
          />

          <div className="mt-3 h-[180px] overflow-hidden rounded-xl border border-dashed border-line bg-label/30 sm:mt-4 sm:h-[248px]">
            {project.cover_media_id ? (
              <MediaThumb
                mediaId={project.cover_media_id}
                alt={`${project.subject} — project photo`}
                className="h-full w-full object-cover"
                fallback={<PhotoPlaceholder label="Loading photo…" />}
              />
            ) : (
              <PhotoPlaceholder label="No photo yet — upload one here, or add one when creating the project." />
            )}
          </div>

          {coverError && <p className="mt-2 text-xs font-medium text-brand">{coverError}</p>}
        </div>

        {/* Financial Snapshot Card */}
        <div className="tech-card rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
          <PanelHead
            icon={ICON_MONEY}
            title="Financial ledger summary"
            subtitle="Contract billing & collection progress"
            right={
              <button
                type="button"
                onClick={() => onNavigateTab('billing')}
                className="inline-flex min-h-[24px] items-center text-xs font-semibold text-brand hover:underline"
              >
                Open Billing →
              </button>
            }
          />

          <div className="mt-4 space-y-3.5">
            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-steel">Billed against contract</span>
                <span className="font-mono font-bold tabular-nums text-ink">
                  {billedPct}% · {formatCurrency(centsToString(billedCents))} /{' '}
                  {formatCurrency(centsToString(contractCents))}
                </span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-label">
                <div
                  className="h-full rounded-full bg-blue-500 transition-[width] duration-500"
                  style={{ width: `${billedPct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-steel">Collected vs net billed</span>
                <span className="font-mono font-bold tabular-nums text-ink">
                  {collectedPct}% · {formatCurrency(centsToString(collectedCents))}
                </span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-label">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-[width] duration-500"
                  style={{ width: `${collectedPct}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <div className="rounded-xl border border-line/50 bg-label/25 px-3 py-2.5">
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-steel">
                  Unbilled backlog
                </div>
                <div className="mt-1 font-mono text-sm font-extrabold tabular-nums text-ink">
                  {formatCurrency(centsToString(unbilledCents))}
                </div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2.5">
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-800">
                  Outstanding AR
                </div>
                <div className="mt-1 font-mono text-sm font-extrabold tabular-nums text-amber-900">
                  {formatCurrency(centsToString(outstandingCents))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Client Snapshot Card */}
        <div className="tech-card rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
          <PanelHead
            icon={ICON_BUILDING}
            title="Client record"
            right={<Chip>{client.client_code}</Chip>}
          />

          <div className="mt-4 flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-light text-sm font-black text-brand">
              {client.name.slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <div className="font-bold text-ink">{client.name}</div>
              <div className="mt-0.5 text-xs text-steel">
                {client.tin ? `TIN ${client.tin}` : 'No TIN recorded'}
              </div>
            </div>
          </div>

          <dl className="mt-4 space-y-2.5 text-xs">
            <div>
              <dt className="font-mono text-[10px] font-bold uppercase tracking-wider text-steel">
                Billing address
              </dt>
              <dd className="mt-0.5 text-sm text-ink">{fullAddress || '—'}</dd>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <dt className="font-mono text-[10px] font-bold uppercase tracking-wider text-steel">
                  Phone
                </dt>
                <dd className="mt-0.5 text-sm text-ink">{client.phone ?? '—'}</dd>
              </div>
              <div>
                <dt className="font-mono text-[10px] font-bold uppercase tracking-wider text-steel">
                  Email
                </dt>
                <dd className="mt-0.5 truncate text-sm">
                  {client.email ? (
                    <a className="text-brand hover:underline" href={`mailto:${client.email}`}>
                      {client.email}
                    </a>
                  ) : (
                    '—'
                  )}
                </dd>
              </div>
            </div>
          </dl>

          <div className="mt-4 border-t border-line/50 pt-3">
            <Link
              to={`/clients?client_id=${client.id}`}
              className="inline-flex min-h-[24px] items-center text-xs font-semibold text-brand hover:underline"
            >
              Inspect contacts &amp; profile in Clients →
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}

function EditProjectDetailsForm({
  project,
  submitting,
  error,
  onSubmit,
  onCancel,
}: {
  project: Project
  submitting: boolean
  error: string | null
  onSubmit: (payload: ProjectUpdate) => void
  onCancel: () => void
}) {
  const [form, setForm] = useState({
    subject: project.subject,
    location: project.location ?? '',
    po_number: project.po_number ?? '',
    network_no: project.network_no ?? '',
    notes: project.notes ?? '',
  })

  return (
    <form
      className="mt-4 space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit({
          subject: form.subject.trim(),
          location: form.location.trim() || null,
          po_number: form.po_number.trim() || null,
          network_no: form.network_no.trim() || null,
          notes: form.notes.trim() || null,
        })
      }}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Subject / scope" required>
            <input
              className={inputClass}
              value={form.subject}
              onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
              required
              minLength={2}
            />
          </Field>
        </div>
        <Field label="Site location">
          <input
            className={inputClass}
            value={form.location}
            onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
          />
        </Field>
        <Field label="PO number">
          <input
            className={inputClass}
            value={form.po_number}
            onChange={(e) => setForm((f) => ({ ...f, po_number: e.target.value }))}
          />
        </Field>
        <Field label="Network no.">
          <input
            className={inputClass}
            value={form.network_no}
            onChange={(e) => setForm((f) => ({ ...f, network_no: e.target.value }))}
          />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Scope notes">
            <textarea
              className={inputClass}
              rows={3}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </Field>
        </div>
      </div>
      {error && <p className="text-xs font-medium text-brand">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={submitting}>
          {submitting ? 'Saving…' : 'Save details'}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
