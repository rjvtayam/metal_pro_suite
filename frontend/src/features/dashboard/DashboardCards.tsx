import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type {
  ActionQueueItem,
  ActivityFeedItem,
  CertificateBreakdownOut,
  CommercialBreakdownOut,
  RecentProjectOut,
  ReceivableItem,
} from '../../shared/api/generated/model'
import { formatCurrency, formatDate } from '../../shared/lib/formatters'
import { centsToString, pctOfCents as pctBig, toCents } from '../../shared/lib/money'
import type { RealtimeStatus } from '../../shared/lib/realtimeContext'
import { Chip, PanelHead } from '../../shared/ui/Panel'
import { Badge, StatusBadge } from '../../shared/ui/StatusBadge'
import { can } from '../auth/permissions'

const ICON_QUEUE = (
  <>
    <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
    <rect x="9" y="3" width="6" height="4" rx="1" />
    <path d="M9 12h6M9 16h4" />
  </>
)
const ICON_PIPELINE = (
  <>
    <path d="M3 7h18v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm5 0V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
  </>
)
const ICON_MONEY = (
  <>
    <rect x="3" y="6" width="18" height="13" rx="2" />
    <path d="M3 10h18M16.5 14.5h.01" />
  </>
)
const ICON_SHIELD = (
  <>
    <path d="M12 3 5 6v5.5c0 4.2 2.9 7.9 7 9.5 4.1-1.6 7-5.3 7-9.5V6l-7-3Z" />
    <path d="m9 12 2 2 4-4" />
  </>
)
const ICON_PULSE = <path d="M3 12h4l3-7 4 14 3-7h4" />

function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`tech-card flex h-full flex-col rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5 ${className}`}
    >
      {children}
    </div>
  )
}

/* ----------------------------------------------------- Card A: Action Queue */

const TAB_BY_KIND: Record<string, string> = {
  quotation: 'quotation',
  billing: 'billing',
  coc: 'coc',
  wac: 'warranty',
}

const READ_PERM_BY_KIND: Record<string, string> = {
  quotation: 'quotation.read',
  billing: 'billing.read',
  coc: 'certificate.read',
  wac: 'certificate.read',
}

const KIND_TONE: Record<string, 'blue' | 'purple' | 'amber' | 'green'> = {
  billing: 'amber',
  quotation: 'blue',
  coc: 'green',
  wac: 'purple',
}

export function ActionQueueCard({
  items,
  role,
  loading,
}: {
  items: ActionQueueItem[]
  role: string | null
  loading: boolean
}) {
  const navigate = useNavigate()
  const visible = items
    .filter((it) => can(role, READ_PERM_BY_KIND[it.kind] ?? 'project.read'))
    .slice(0, 6)

  return (
    <Card>
      <PanelHead
        icon={ICON_QUEUE}
        title="Needs action"
        right={<Chip>{visible.length} open</Chip>}
      />

      {loading ? (
        <div className="mt-4 space-y-2.5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-12 rounded-xl" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <div className="mt-6 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-line/70 bg-label/40 px-4 py-8 text-center">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <svg
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <path d="m5 13 4 4L19 7" className="check-draw" />
            </svg>
          </span>
          <p className="mt-3 text-sm font-semibold text-ink">All caught up</p>
          <p className="mt-1 text-xs text-steel">
            No pending drafts, approvals, or signatures in the queue.
          </p>
        </div>
      ) : (
        <ul className="mt-3 divide-y divide-line/50">
          {visible.map((it) => {
            const tab = TAB_BY_KIND[it.kind] ?? ''
            return (
              <li key={`${it.kind}-${it.doc_no}`}>
                <button
                  type="button"
                  onClick={() => navigate(`/projects/${it.project_id}/${tab}`)}
                  className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition hover:bg-label/70"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={KIND_TONE[it.kind] ?? 'blue'}>
                        {it.kind.toUpperCase()}
                      </Badge>
                      <span className="font-mono text-xs font-bold text-ink">{it.doc_no}</span>
                      <StatusBadge status={it.status} />
                    </div>
                    <div className="mt-1 truncate text-xs text-steel">
                      <span className="font-mono font-semibold text-brand">{it.project_code}</span>
                      {' · '}
                      {it.subject}
                    </div>
                  </div>
                  {it.amount && (
                    <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-ink">
                      {formatCurrency(it.amount)}
                    </span>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

/* ------------------------------------------------- Card B: Project Pipeline */

const STAGES: { key: string; label: string; color: string }[] = [
  { key: 'inquiry', label: 'Inquiry', color: '#64748b' },
  { key: 'quoting', label: 'Quoting', color: '#3b82f6' },
  { key: 'awarded', label: 'Awarded', color: '#8b5cf6' },
  { key: 'in_progress', label: 'In progress', color: '#ef3b3f' },
  { key: 'completed', label: 'Completed', color: '#10b981' },
  { key: 'cancelled', label: 'Cancelled', color: '#9ca3af' },
]

export function ProjectPipelineCard({
  pipelineCounts,
  recentProjects,
  totalProjects,
  loading,
}: {
  pipelineCounts: Record<string, number>
  recentProjects: RecentProjectOut[]
  totalProjects: number
  loading: boolean
}) {
  const navigate = useNavigate()
  const sumStages = STAGES.reduce((n, s) => n + (pipelineCounts[s.key] ?? 0), 0)

  return (
    <Card>
      <PanelHead
        icon={ICON_PIPELINE}
        title="Project pipeline"
        right={
          <Link
            to="/projects"
            className="inline-flex min-h-[24px] items-center text-xs font-semibold text-brand transition hover:underline"
          >
            View all ({totalProjects}) →
          </Link>
        }
      />

      {loading ? (
        <div className="mt-4 space-y-3">
          <div className="skeleton h-10 rounded-xl" />
          <div className="skeleton h-40 rounded-xl" />
        </div>
      ) : (
        <>
          {/* 6-stage proportional bar + clickable filters */}
          <div className="mt-3.5 rounded-xl border border-line/60 bg-label/40 p-3">
            <div className="flex h-2.5 overflow-hidden rounded-full bg-white ring-1 ring-line/40">
              {STAGES.map((s) => {
                const count = pipelineCounts[s.key] ?? 0
                const widthPct = sumStages > 0 ? (count / sumStages) * 100 : 0
                if (count === 0) return null
                return (
                  <div
                    key={s.key}
                    title={`${s.label}: ${count}`}
                    style={{ width: `${widthPct}%`, backgroundColor: s.color }}
                    className="h-full transition-all duration-300"
                  />
                )
              })}
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-1.5 sm:grid-cols-6">
              {STAGES.map((s) => {
                const count = pipelineCounts[s.key] ?? 0
                return (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => navigate(`/projects?status=${s.key}`)}
                    className={`rounded-lg border border-line/50 bg-white px-2 py-1.5 text-left transition hover:border-brand/50 ${
                      count === 0 ? 'opacity-55' : ''
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: s.color }}
                        aria-hidden
                      />
                      <span className="truncate text-[10px] font-semibold text-steel">
                        {s.label}
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-extrabold tabular-nums text-ink">
                      {count}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Enriched Recent Projects */}
          <div className="mt-3.5">
            <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-steel">
              Recent projects
            </div>
            {recentProjects.length === 0 ? (
              <p className="py-4 text-sm text-steel">
                No projects yet — create the first one to start tracking.
              </p>
            ) : (
              <ul className="divide-y divide-line/50">
                {recentProjects.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => navigate(`/projects/${p.id}`)}
                      className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition hover:bg-label/70"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-ink">
                          {p.subject}
                        </span>
                        <span className="block truncate text-[11px] text-steel">
                          <span className="font-mono font-semibold text-brand">
                            {p.project_code}
                          </span>
                          {' · '}
                          {p.client_name}
                        </span>
                      </span>
                      <StatusBadge status={p.status} />
                      <span className="w-24 shrink-0 text-right font-mono text-xs font-bold tabular-nums text-ink">
                        {formatCurrency(p.contract_amount)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </Card>
  )
}

/* --------------------------------------------- Card C: AR & Collection Health */

export function CollectionHealthCard({
  contractTotal,
  billedTotal,
  collectedTotal,
  outstandingTotal,
  unbilledTotal,
  topReceivables,
  canReadBilling,
  loading,
}: {
  contractTotal: string
  billedTotal: string
  collectedTotal: string
  outstandingTotal: string
  unbilledTotal: string
  topReceivables: ReceivableItem[]
  canReadBilling: boolean
  loading: boolean
}) {
  const navigate = useNavigate()
  const contractC = toCents(contractTotal)
  const billedC = toCents(billedTotal)
  const collectedC = toCents(collectedTotal)
  const outstandingC = toCents(outstandingTotal)
  const unbilledC = toCents(unbilledTotal)

  const colPct = pctBig(collectedC, contractC)
  const outPct = pctBig(outstandingC, contractC)
  const unbPct = Math.max(0, 100 - colPct - outPct)
  const billedRate = pctBig(billedC, contractC)
  const collectRate = pctBig(collectedC, billedC)

  return (
    <Card>
      <PanelHead
        icon={ICON_MONEY}
        title="Collection health"
        right={
          canReadBilling ? (
            <Link
              to="/billing/ledger"
              className="inline-flex min-h-[24px] items-center text-xs font-semibold text-brand transition hover:underline"
            >
              AR Ledger →
            </Link>
          ) : undefined
        }
      />

      {loading ? (
        <div className="mt-4 space-y-3">
          <div className="skeleton h-14 rounded-xl" />
          <div className="skeleton h-32 rounded-xl" />
        </div>
      ) : (
        <>
          <div className="mt-3.5 rounded-xl border border-line/60 bg-label/40 p-3">
            <div className="flex items-center justify-between text-[11px] font-semibold">
              <span className="text-steel">Contract utilization</span>
              <span className="font-mono text-ink">
                {billedRate}% billed · {collectRate}% collected
              </span>
            </div>
            <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-white ring-1 ring-line/40">
              {collectedC > 0n && (
                <div style={{ width: `${colPct}%` }} className="bg-emerald-500" />
              )}
              {outstandingC > 0n && (
                <div style={{ width: `${outPct}%` }} className="bg-amber-400" />
              )}
              {unbilledC > 0n && (
                <div style={{ width: `${unbPct}%` }} className="bg-slate-300" />
              )}
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2 text-[10px]">
              <div>
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" />{' '}
                <span className="text-steel">Collected</span>
                <div className="truncate font-mono font-bold text-ink">
                  {formatCurrency(centsToString(collectedC))}
                </div>
              </div>
              <div>
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-400" />{' '}
                <span className="text-steel">Due</span>
                <div className="truncate font-mono font-bold text-ink">
                  {formatCurrency(centsToString(outstandingC))}
                </div>
              </div>
              <div>
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-slate-300" />{' '}
                <span className="text-steel">Unbilled</span>
                <div className="truncate font-mono font-bold text-ink">
                  {formatCurrency(centsToString(unbilledC))}
                </div>
              </div>
            </div>
          </div>

          <div className="mt-3.5 flex-1">
            <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-steel">
              Top open receivables
            </div>
            {topReceivables.length === 0 ? (
              <p className="py-4 text-xs text-steel">No outstanding receivables.</p>
            ) : (
              <ul className="divide-y divide-line/50">
                {topReceivables.map((r) => (
                  <li key={r.project_id}>
                    <button
                      type="button"
                      onClick={() => navigate(`/projects/${r.project_id}/billing`)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-1.5 py-2 text-left transition hover:bg-label/70"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-mono text-[11px] font-semibold text-brand">
                          {r.project_code}
                        </span>
                        <span className="block truncate text-xs text-ink">{r.subject}</span>
                      </span>
                      <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-brand">
                        {formatCurrency(r.outstanding_amount)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </Card>
  )
}

/* ------------------------------------------- Card D: Closeout & Warranty Watch */

export function CertificatesWatchCard({
  breakdown,
  loading,
}: {
  breakdown?: CertificateBreakdownOut
  loading: boolean
}) {
  const navigate = useNavigate()

  return (
    <Card>
      <PanelHead
        icon={ICON_SHIELD}
        title="Closeout & warranty"
        right={
          <Link
            to="/certificates/coc"
            className="inline-flex min-h-[24px] items-center text-xs font-semibold text-brand transition hover:underline"
          >
            All COCs →
          </Link>
        }
      />

      {loading || !breakdown ? (
        <div className="mt-4 space-y-3">
          <div className="skeleton h-16 rounded-xl" />
          <div className="skeleton h-28 rounded-xl" />
        </div>
      ) : (
        <>
          <div className="mt-3.5 grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-line/60 bg-label/40 p-3">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-steel">
                COC status
              </div>
              <div className="mt-2 space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-steel">Draft</span>
                  <span className="font-mono font-bold text-ink">{breakdown.coc_draft}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-steel">Issued</span>
                  <span className="font-mono font-bold text-blue-700">{breakdown.coc_issued}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-steel">Signed</span>
                  <span className="font-mono font-bold text-emerald-700">
                    {breakdown.coc_signed}
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-line/60 bg-label/40 p-3">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-steel">
                WAC status
              </div>
              <div className="mt-2 space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-steel">Draft</span>
                  <span className="font-mono font-bold text-ink">{breakdown.wac_draft}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-steel">Issued</span>
                  <span className="font-mono font-bold text-blue-700">{breakdown.wac_issued}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-steel">Signed</span>
                  <span className="font-mono font-bold text-emerald-700">
                    {breakdown.wac_signed}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-3.5 flex-1">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-steel">
                Warranties expiring (30d)
              </span>
              <Chip>{breakdown.active_warranties} active</Chip>
            </div>
            {breakdown.expiring_warranties.length === 0 ? (
              <p className="py-4 text-xs text-steel">
                No warranties expiring in the next 30 days.
              </p>
            ) : (
              <ul className="divide-y divide-line/50">
                {breakdown.expiring_warranties.map((w) => (
                  <li key={w.id}>
                    <button
                      type="button"
                      onClick={() => navigate(`/projects/${w.project_id}/warranty`)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-1.5 py-2 text-left transition hover:bg-label/70"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-mono text-[11px] font-bold text-ink">
                          {w.wac_no} · <span className="text-brand">{w.project_code}</span>
                        </span>
                        <span className="block truncate text-xs text-steel">{w.subject}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[11px] font-semibold text-amber-700">
                        {formatDate(w.warranty_end_date)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </Card>
  )
}

/* ------------------------------------- Card E: Live Activity & Command Strip */

function formatShortTimestamp(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('en-PH', {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function LiveActivityCard({
  items,
  realtimeStatus,
  role,
  loading,
}: {
  items: ActivityFeedItem[]
  realtimeStatus: RealtimeStatus
  role: string | null
  loading: boolean
}) {
  const shortcuts = [
    can(role, 'client.write') ? { label: '+ Client', to: '/clients' } : null,
    can(role, 'project.write') ? { label: '+ Project', to: '/projects' } : null,
    can(role, 'billing.read') ? { label: 'AR Ledger', to: '/billing/ledger' } : null,
    can(role, '*') ? { label: 'Audit', to: '/audit' } : null,
  ].filter((x): x is { label: string; to: string } => x !== null)

  return (
    <Card>
      <PanelHead
        icon={ICON_PULSE}
        title="Live activity"
        right={<Chip>{realtimeStatus === 'live' ? 'SSE live' : 'Syncing'}</Chip>}
      />

      {loading ? (
        <div className="mt-4 space-y-2.5">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-10 rounded-lg" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="mt-4 flex-1 text-xs text-steel">No recorded operations yet.</p>
      ) : (
        <ul className="mt-3 flex-1 divide-y divide-line/50">
          {items.map((a) => {
            const initials = (a.actor_name ?? 'S').slice(0, 1).toUpperCase()
            return (
              <li key={a.id} className="flex items-start gap-2.5 py-2">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#141519] text-[10px] font-bold text-white">
                  {initials}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs text-ink">
                    <span className="font-semibold">{a.actor_name ?? 'System'}</span>{' '}
                    <span className="text-steel">{a.action.replace('.', ' ')}</span>{' '}
                    <span className="font-mono font-semibold text-brand">{a.label}</span>
                  </div>
                  <div className="font-mono text-[10px] text-steel">
                    {formatShortTimestamp(a.created_at)}
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {shortcuts.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#141519] px-3.5 py-2.5">
          {shortcuts.map((s) => (
            <Link
              key={s.to}
              to={s.to}
              className="inline-flex min-h-[24px] items-center text-[11px] font-semibold text-white/75 transition hover:text-white"
            >
              {s.label}
            </Link>
          ))}
        </div>
      )}
    </Card>
  )
}

/* ------------------------------------------- Card F: Quotations & BOM Watch */

const ICON_DOC_STACK = (
  <>
    <path d="M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1Z" />
    <path d="M8 6H6a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1h-2" />
    <path d="M9 11h6M9 15h4" />
  </>
)

export function CommercialWatchCard({
  breakdown,
  loading,
}: {
  breakdown?: CommercialBreakdownOut
  loading: boolean
}) {
  const qStats = breakdown?.quotation_by_status ?? {}
  const bStats = breakdown?.bom_by_status ?? {}
  const qTotal = Object.values(qStats).reduce((s, n) => s + n, 0)
  const bTotal = Object.values(bStats).reduce((s, n) => s + n, 0)

  return (
    <Card>
      <PanelHead
        icon={ICON_DOC_STACK}
        title="Quotations & BOMs"
        right={<Chip>{qTotal + bTotal} docs</Chip>}
      />

      {loading || !breakdown ? (
        <div className="mt-4 space-y-3">
          <div className="skeleton h-16 rounded-xl" />
          <div className="skeleton h-28 rounded-xl" />
        </div>
      ) : (
        <>
          <div className="mt-3.5 grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-line/60 bg-label/40 p-3">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-steel">
                Quotations
              </div>
              <div className="mt-2 space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-steel">Draft / Sent</span>
                  <span className="font-mono font-bold text-ink">
                    {(qStats.draft ?? 0) + (qStats.sent ?? 0)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-steel">Accepted</span>
                  <span className="font-mono font-bold text-emerald-700">
                    {qStats.accepted ?? 0}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-steel">Rev / Rej</span>
                  <span className="font-mono font-bold text-steel">
                    {(qStats.superseded ?? 0) + (qStats.rejected ?? 0) + (qStats.expired ?? 0)}
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-line/60 bg-label/40 p-3">
              <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-steel">
                BOM versions
              </div>
              <div className="mt-2 space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-steel">Draft</span>
                  <span className="font-mono font-bold text-ink">{bStats.draft ?? 0}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-steel">Released</span>
                  <span className="font-mono font-bold text-blue-700">{bStats.released ?? 0}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-steel">Superseded</span>
                  <span className="font-mono font-bold text-steel">{bStats.superseded ?? 0}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-3.5 flex-1 space-y-2.5 text-xs">
            <div className="rounded-xl border border-line/60 bg-white px-3 py-2.5">
              <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase text-steel">
                <span>Original vs. Variations</span>
                <span>
                  {breakdown.quotation_original_count} orig · {breakdown.quotation_variation_count}{' '}
                  var
                </span>
              </div>
              <div className="mt-1.5 flex items-center justify-between tabular-nums">
                <span className="font-mono font-semibold text-ink">
                  {formatCurrency(breakdown.quotation_original_total)}
                </span>
                <span className="font-mono text-[11px] font-semibold text-purple-700">
                  +{formatCurrency(breakdown.quotation_variation_total)} var
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-line/60 bg-white px-3 py-2.5">
              <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase text-steel">
                <span>Engineering BOM Split</span>
                <span>{bTotal} total</span>
              </div>
              <div className="mt-1.5 flex items-center justify-between text-xs font-semibold text-ink">
                <span>Estimating: {breakdown.bom_estimating_count}</span>
                <span className="text-blue-700">
                  Fabrication: {breakdown.bom_fabrication_count}
                </span>
              </div>
            </div>
          </div>
        </>
      )}
    </Card>
  )
}
