export const COMPANY_PROFILE_INFO = {
  legalName: 'Metal-Pro Industrial Products and Services',
  shortName: 'METAL-PRO',
  tagline: 'Industrial Products & Services',
  generalManager: 'Elmer E. Donato',
  managerTitle: 'General Manager',
  operationsAddress:
    'Calamba Hills Village 1, B9-L5-P2, Denver Street, Barandal, Calamba, 4027 Laguna',
  registeredAddress:
    'Block 35, Lot 16, Seattle St., Calamba Hills, Bo. Barandal, Calamba City, Laguna 4027',
  plusCode: '644C+6V Calamba, Laguna',
  phoneDisplay: '(049) 566-5506',
  phoneRaw: '(049566) 5506',
  phoneHref: 'tel:+63495665506',
  emailDisplay: 'admin@metalpro-industrial.com',
  emailHref: 'mailto:admin@metalpro-industrial.com',
  websiteDisplay: 'metalpro-industrial.com',
  operatingHours: 'Monday – Saturday · 08:00 AM – 05:00 PM PHT',
  coverageZones: [
    'Calamba & Laguna Industrial Parks',
    'CALABARZON Manufacturing Corridor',
    'Metro Manila & NCR Commercial Sites',
  ],
} as const

export interface CapabilityPillar {
  id: string
  code: string
  tag: string
  title: string
  summary: string
  materials: string[]
  deliverables: string[]
  applications: string
}

export const CAPABILITY_PILLARS: CapabilityPillar[] = [
  {
    id: 'structural-steel',
    code: '01 · STRUCTURAL',
    tag: 'FABRICATION',
    title: 'Structural Steel Fabrication',
    summary:
      'Shop-fabricated primary and secondary steel framing engineered for dimensional fit-up, weld integrity, and rapid field erection.',
    materials: ['Wide-Flange & Channel Sections', 'Structural Tubulars & Angles', 'Anchor & Base Plates'],
    deliverables: [
      'Canopies, loading bay overhangs & warehouse trusses',
      'Mezzanine decks, industrial platforms & catwalks',
      'Pipe racks, equipment skids & heavy support frames',
    ],
    applications: 'Manufacturing facilities, logistics hubs & commercial complexes',
  },
  {
    id: 'stainless-metalwork',
    code: '02 · SS304',
    tag: 'CUSTOM METAL',
    title: 'SS304 Custom Metalwork',
    summary:
      'Hygienic and corrosion-resistant stainless steel fabrication tailored for cleanrooms, production lines, and demanding industrial floors.',
    materials: ['SS304 Sheet & Plate', 'Sanitary Grade Tubing', 'Brushed & Satin Finishes'],
    deliverables: [
      'Cleanroom worktables, pass-throughs & utility enclosures',
      'Machine safety guards, hoppers, chutes & industrial louvers',
      'Custom stainless trolleys, drainage grates & curbing',
    ],
    applications: 'Food & beverage lines, electronics plants & laboratory zones',
  },
  {
    id: 'protective-coatings',
    code: '03 · SURFACE',
    tag: 'COATINGS',
    title: 'Protective Coating Systems',
    summary:
      'Multi-coat surface preparation and industrial finish application designed to extend asset service life in humid and high-wear environments.',
    materials: ['Zinc-Rich / Red Oxide Primers', 'Industrial Epoxy Systems', 'Polyurethane Topcoats'],
    deliverables: [
      'Controlled surface cleaning, degreasing & mill-scale prep',
      'Multi-layer shop primer and intermediate barrier builds',
      'Color-matched protective topcoats & field touch-up kits',
    ],
    applications: 'Exterior canopies, structural frames & chemical-adjacent walkways',
  },
  {
    id: 'site-erection',
    code: '04 · FIELD OPS',
    tag: 'ERECTION',
    title: 'Site Delivery & Erection',
    summary:
      'Coordinated mobilization, rigging, alignment, and on-site installation executed by experienced crews from Calamba across NCR.',
    materials: ['Certified Rigging Gear', 'Chemical & Mechanical Anchors', 'Field Torque & Leveling'],
    deliverables: [
      'Scheduled shop-to-site transport & sequencing',
      'Anchored base setting, bolting, field welding & plumbing',
      'Before/after photographic documentation & punch-list sign-off',
    ],
    applications: 'Active plant retrofits, shutdown turnarounds & new builds',
  },
]

export interface IndustrySector {
  code: string
  name: string
  focus: string
}

export const INDUSTRY_SECTORS: IndustrySector[] = [
  {
    code: 'SEC · 01',
    name: 'Industrial Manufacturing',
    focus: 'Production floor platforms, machine guarding, overhead supports & utility racks.',
  },
  {
    code: 'SEC · 02',
    name: 'Logistics & Warehousing',
    focus: 'Loading bay canopies, rack protection bollards, mezzanine storage & dock gates.',
  },
  {
    code: 'SEC · 03',
    name: 'Food, Beverage & Cleanrooms',
    focus: 'SS304 custom tables, washdown stations, enclosed frames & sanitary metalwork.',
  },
  {
    code: 'SEC · 04',
    name: 'Commercial & Institutional',
    focus: 'Architectural steel canopies, perimeter security assemblies & facility upgrades.',
  },
]

export interface GovernanceStep {
  step: string
  docRef: string
  title: string
  detail: string
}

export const GOVERNANCE_WORKFLOW: GovernanceStep[] = [
  {
    step: '01',
    docRef: 'PRJ · SITE BRIEF',
    title: 'Technical Inspection & Scope Capture',
    detail:
      'Site dimensions, field constraints, and operational safety requirements are documented into an anchored project record.',
  },
  {
    step: '02',
    docRef: 'QT · 12% VAT LEDGER',
    title: 'Itemized Quotation & Baseline Lock',
    detail:
      'Line-by-line quantities, units, lead times, and VAT-transparent pricing are issued cleanly and frozen upon client approval.',
  },
  {
    step: '03',
    docRef: 'BOM · REVISION CONTROL',
    title: 'Engineered Bill of Materials',
    detail:
      'Estimating and fabrication BOMs keep shop cuts, hardware grades, and coating schedules aligned with the approved scope.',
  },
  {
    step: '04',
    docRef: 'COC · BEFORE / AFTER',
    title: 'Fabrication, Erection & Photo-Verified COC',
    detail:
      'Shop fabrication, protective finishing, and site installation conclude with a multi-page Certificate of Completion carrying before/after photo proof.',
  },
  {
    step: '05',
    docRef: 'WAC · AR TRANSPARENCY',
    title: 'Warranty Acceptance & Milestone Billing',
    detail:
      'Formal Work Acceptance & Warranty sign-off paired with line-matched downpayment, progress, and retention billing statements.',
  },
]

export const CORE_PILLARS = [
  {
    tag: '01 · PRECISION',
    title: 'Shop-to-Site Accuracy',
    copy: 'Every assembly is detailed and fabricated to fit clean on first arrival, minimizing plant downtime during installation.',
  },
  {
    tag: '02 · TRACEABILITY',
    title: 'Verifiable Documentation',
    copy: 'Clients receive numbered quotations, itemized BOM controls, before/after site photos, and signed warranty certificates.',
  },
  {
    tag: '03 · ACCOUNTABILITY',
    title: 'Direct Principal Oversight',
    copy: 'Projects are supervised from estimation through handover under General Manager Elmer E. Donato in Calamba, Laguna.',
  },
  {
    tag: '04 · TRANSPARENCY',
    title: 'Exact-Decimal Financial Clarity',
    copy: 'Line-matched accomplishment billing and retention tracking keep client procurement and finance aligned at every milestone.',
  },
] as const
