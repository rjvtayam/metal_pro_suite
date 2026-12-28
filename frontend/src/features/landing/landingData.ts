import {
  IconAward,
  IconCalc,
  IconDoc,
  IconLayers,
  IconShield,
  IconWallet,
} from './LandingIcons'

export const STEPS = [
  {
    n: '01',
    title: 'Inquiry',
    copy: 'Capture the client, site and job details — the anchor for everything that follows.',
    prefix: 'PRJ-YYYY-NNNN',
    owner: 'Sales Estimator / PM',
    safeguard: 'Links master client TIN & site coordinates cleanly from day one.',
    icon: IconDoc,
  },
  {
    n: '02',
    title: 'Quotation',
    copy: 'Versioned revisions with exact peso math, VAT and an approve-or-reject paper trail.',
    prefix: 'QT-YYYY-NNNN-R1',
    owner: 'Sales Estimator',
    safeguard: 'Totals freeze on issue; client acceptance sets the baseline contract amount.',
    icon: IconDoc,
  },
  {
    n: '03',
    title: 'BOM',
    copy: 'Estimating and fabrication bills of materials — release one, supersede the rest.',
    prefix: 'BOM v1 · v2 · v3',
    owner: 'Engineer',
    safeguard: 'Only one active released BOM exists per type — stale sheets auto-supersede.',
    icon: IconLayers,
  },
  {
    n: '04',
    title: 'Certificates',
    copy: 'COC and WAC with photo annexes, customer snapshots and print-ready PDFs.',
    prefix: 'COC / WAC',
    owner: 'Project Manager / QA',
    safeguard: 'Before/after photos, warranties and client sign-off lock permanently on sign.',
    icon: IconAward,
  },
  {
    n: '05',
    title: 'Billing',
    copy: 'Progress billing, retention and payments against the frozen contract line-by-line.',
    prefix: 'PB / DP / FB / RR',
    owner: 'Finance / PM',
    safeguard: 'Line-by-line previous/to-date snapshots prevent overbilling above contract.',
    icon: IconWallet,
  },
]

export const FEATURES = [
  {
    code: '01 · QUOTES',
    tag: 'CORE',
    spec: '12% VAT · Frozen at issue',
    title: 'Quotation engine',
    copy: 'Draft, issue, revise and negotiate. Totals freeze at issue; variations roll into the contract — never into the baseline.',
    icon: IconDoc,
  },
  {
    code: '02 · BOM',
    tag: 'ENG',
    spec: 'Auto-superseding revisions',
    title: 'Versioned BOMs',
    copy: 'v1, v2, v3 per project and type. Releasing a new version automatically supersedes the old one — one source of truth.',
    icon: IconLayers,
  },
  {
    code: '03 · CLOSEOUT',
    tag: 'QA',
    spec: '3-page photo annex + WAC',
    title: 'Completion certificates',
    copy: 'Three-page COCs with before/after photo scope tables and a signed Work Acceptance & Warranty certificate.',
    icon: IconAward,
  },
  {
    code: '04 · LEDGER',
    tag: 'AR',
    spec: '19-column AR snapshots',
    title: 'Unified billing',
    copy: 'Downpayment, progress, final and retention release on one ledger with line-matched previous/to-date snapshots.',
    icon: IconWallet,
  },
  {
    code: '05 · ACCESS',
    tag: 'RBAC',
    spec: '6-role API enforcement',
    title: 'Role-based control',
    copy: 'Six roles from estimator to finance. Issue, approve and payment actions are enforced by the API, not just the UI.',
    icon: IconShield,
  },
  {
    code: '06 · PRECISION',
    tag: 'MATH',
    spec: 'Decimal HALF_UP exact',
    title: 'Exact money math',
    copy: 'Decimal end to end — HALF_UP to two places. No floating point, ever. What you see is what the ledger holds.',
    icon: IconCalc,
  },
]

export const FACTS: {
  tag: string
  value: number
  suffix: string
  label: string
  format: (n: number) => string
}[] = [
  {
    tag: '01 · ACCESS',
    value: 6,
    suffix: '',
    label: 'Roles with enforced permissions',
    format: (n) => String(Math.round(n)),
  },
  {
    tag: '02 · EXPORTS',
    value: 3,
    suffix: '',
    label: 'Print-ready PDF formats',
    format: (n) => String(Math.round(n)),
  },
  {
    tag: '03 · SCHEMA',
    value: 19,
    suffix: '',
    label: 'Relational tables, fully traced',
    format: (n) => String(Math.round(n)),
  },
  {
    tag: '04 · LEDGER',
    value: 100,
    suffix: '%',
    label: 'Exact-decimal money handling',
    format: (n) => `${Math.round(n)}`,
  },
]

export const PAINS = [
  'Quotation revisions retyped into fresh spreadsheets — the approved version is anyone’s guess.',
  'COCs and warranties rebuilt by hand in Word for every completed job.',
  'Progress billings figured in Excel, then reconciled to the contract after the fact.',
  'Material lists drifting away from the quotation they were priced from.',
]

export const ANSWERS = [
  'Every revision numbered, approved and frozen — the baseline is unmistakable.',
  'Certificates generated from the project record, with photo annexes, on company letterhead.',
  'Billings line-matched to the frozen contract — overbilling blocked before it issues.',
  'One auditable trail: who issued, approved and signed what, and when.',
]

export const ISSUED_DOCS = [
  {
    no: 'COC-2026-0001',
    status: 'Signed',
    tone: 'bg-emerald-50 text-emerald-700',
    detail: '3-page Certificate of Completion with before & after site photos.',
  },
  {
    no: 'WAC-2026-0001',
    status: 'Signed',
    tone: 'bg-emerald-50 text-emerald-700',
    detail: 'Work Acceptance & Warranty certificate signed by owner QA.',
  },
  {
    no: 'PB-2026-0001-01',
    status: 'Approved',
    tone: 'bg-brand-light text-brand',
    detail: '19-column Progress Billing frozen with line-matched previous/to-date totals.',
  },
]

export const NAV_ITEMS = [
  { id: 'purpose', code: '01', label: 'Purpose', desc: 'Single system of record' },
  { id: 'workflow', code: '02', label: 'Workflow', desc: '5-stage inquiry to cash' },
  { id: 'features', code: '03', label: 'Features', desc: '6 modules & RBAC matrix' },
  { id: 'about', code: '04', label: 'Company', desc: 'Letterhead & capabilities' },
  { id: 'location', code: '05', label: 'Location', desc: 'Calamba live OpenStreetMap' },
  { id: 'insights', code: '06', label: 'Insights', desc: 'Live YOY trend lines' },
] as const

export const ROLES_OVERVIEW = [
  {
    name: 'Admin',
    stage: 'FULL GOVERNANCE',
    scope: 'Unrestricted access across workspaces, staff accounts, RBAC assignments, and compliance audit logs.',
    badge: 'All Modules · Audit',
  },
  {
    name: 'Sales Estimator',
    stage: 'PRE-AWARD',
    scope: 'Create clients and projects, author multi-revision quotations, issue client proposals, and initiate drafts.',
    badge: 'Clients · QT Issue',
  },
  {
    name: 'Engineer',
    stage: 'TECHNICAL',
    scope: 'Author and maintain estimating and fabrication Bills of Materials plus technical photo documentation.',
    badge: 'BOM v1..vN · Docs',
  },
  {
    name: 'Project Manager',
    stage: 'EXECUTION',
    scope: 'Advance job stages, issue completion & warranty certificates, and coordinate billing milestones.',
    badge: 'COC / WAC Issue',
  },
  {
    name: 'Finance',
    stage: 'TREASURY',
    scope: 'Review, issue, and approve progress/final billings, record payments, and monitor AR retention balances.',
    badge: 'Billing Approve · AR',
  },
  {
    name: 'Fabricator',
    stage: 'SHOP FLOOR',
    scope: 'Read-only access to released fabrication BOMs, project scopes, and approved job records.',
    badge: 'Read-Only Spec',
  },
] as const

export const TRADE_CAPABILITIES = [
  'Structural Steel Fabrication',
  'SS304 Custom Metalwork',
  'Protective Coating Systems',
  'Site Delivery & Erection',
] as const

export type SectionId = (typeof NAV_ITEMS)[number]['id'] | ''

export const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
export const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

/** Illustrative 12-month series shown on the landing page (2026 vs 2025). */
export const AWARDS_SERIES = [2, 3, 2, 4, 5, 4, 6, 5, 7, 6, 8, 9]
export const AWARDS_PRIOR = [1, 2, 2, 2, 3, 3, 4, 3, 4, 5, 4, 5]
export const TURNAROUND_SERIES = [14, 13, 12, 12, 10, 9, 9, 8, 7, 7, 6, 5]
export const TURNAROUND_PRIOR = [17, 17, 16, 16, 15, 15, 14, 14, 13, 13, 12, 12]
export const QUOTES_SERIES = [5, 6, 5, 7, 8, 7, 9, 8, 10, 9, 11, 12]
export const QUOTES_PRIOR = [4, 4, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8]
export const BOM_SERIES = [1, 2, 1, 3, 2, 3, 4, 3, 5, 4, 5, 6]
export const BOM_PRIOR = [1, 1, 2, 1, 2, 2, 2, 3, 2, 3, 3, 3]
export const COC_SERIES = [1, 1, 2, 2, 2, 3, 2, 3, 3, 3, 4, 4]
export const COC_PRIOR = [1, 1, 1, 1, 2, 1, 2, 2, 2, 2, 2, 3]
export const WAC_SERIES = [0, 1, 1, 1, 2, 1, 2, 2, 2, 3, 3, 4]
export const WAC_PRIOR = [0, 1, 1, 1, 1, 1, 1, 2, 1, 2, 2, 2]
