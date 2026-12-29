const COMPANY_ASSET_FILES = import.meta.glob<string>(
  '../../assets/company/*.{jpg,jpeg,png,webp,avif}',
  { eager: true, import: 'default' },
)

function resolveCompanyAsset(slotKey: string): string | null {
  for (const [assetPath, resolvedUrl] of Object.entries(COMPANY_ASSET_FILES)) {
    const file = assetPath.split('/').pop() ?? ''
    const stem = file.replace(/\.[^.]+$/, '').toLowerCase()
    if (stem === slotKey.toLowerCase()) {
      return resolvedUrl
    }
  }
  return null
}

export const COMPANY_PROFILE_INFO = {
  legalName: 'Metal-Pro Industrial Products and Services',
  shortName: 'METAL-PRO',
  tagline: 'Industrial Fabrication & Site Engineering',
  generalManager: 'Elmer E. Donato',
  managerTitle: 'General Manager',
  operationsAddress:
    'Calamba Hills Village 1, B9-L5-P2, Denver Street, Barandal, Calamba, 4027 Laguna',
  registeredAddress:
    'Block 35, Lot 16, Seattle St., Calamba Hills, Bo. Barandal, Calamba City, Laguna 4027',
  plusCode: '644C+6V Calamba, Laguna',
  lat: 14.205563,
  lng: 121.122187,
  phoneDisplay: '(049) 566-5506',
  phoneHref: 'tel:+63495665506',
  emailDisplay: 'admin@metalpro-industrial.com',
  emailHref: 'mailto:admin@metalpro-industrial.com',
  websiteDisplay: 'metalpro-industrial.com',
  operatingHours: 'Monday – Saturday · 08:00 AM – 05:00 PM PHT',
  coverageZones: [
    'Calamba & Cabuyao Industrial Parks',
    'Santa Rosa, Binan & Laguna Technopark',
    'Batangas & Sto. Tomas Industrial Corridor',
    'Metro Manila & NCR Commercial Sites',
  ],
  vendorHighlights: [
    'VAT-Registered Billing & Itemized Quotations',
    'On-Site Technical Survey & Load Detailing',
    'Industrial Park HSE & Hot-Work Readiness',
    'Before/After Photo Closeout & Signed Warranty',
  ],
} as const

export type PlateDiagramKind =
  | 'hero'
  | 'canopy'
  | 'mezzanine'
  | 'ss304'
  | 'racks'
  | 'welding'
  | 'ss304-bay'
  | 'coating'
  | 'erection'

export interface ShowcaseVisualSpec {
  slotKey: string
  plateCode: string
  title: string
  caption: string
  recommendedSize: string
  diagram: PlateDiagramKind
  imageSrc: string | null
}

export const HERO_SHOWCASE: ShowcaseVisualSpec = {
  slotKey: 'hero-fabrication',
  plateCode: 'ARCHIVE · PLATE 00',
  title: 'Barandal Fabrication Floor & Structural Operations',
  caption: 'Steel assembly bay, TIG stainless line & pre-dispatch inspection floor — Calamba, Laguna',
  recommendedSize: '1600×900 px',
  diagram: 'hero',
  imageSrc: resolveCompanyAsset('hero-fabrication'),
}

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
    tag: 'HEAVY STEEL',
    title: 'Structural Steel Fabrication',
    summary:
      'Shop-fabricated primary and secondary steel framing built for dimensional accuracy, structural weld integrity, and rapid field erection.',
    materials: [
      'Wide-Flange Beams & C-Channels',
      'Structural Tubulars, Plates & Angles',
      'Base Plates, Gussets & Anchor Bolts',
    ],
    deliverables: [
      'Loading bay canopies, roof trusses & warehouse extensions',
      'Mezzanine floor decks, access stairs & inspection catwalks',
      'Overhead pipe racks, equipment skids & heavy machine bases',
    ],
    applications: 'Manufacturing facilities, logistics hubs, cold-chain bays & commercial structures',
  },
  {
    id: 'stainless-metalwork',
    code: '02 · SS304',
    tag: 'CUSTOM METAL',
    title: 'SS304 Custom Metalwork',
    summary:
      'Hygienic, corrosion-resistant stainless steel fabrication custom-fitted for cleanrooms, production lines, and heavy washdown environments.',
    materials: [
      'Food & Cleanroom Grade SS304 Sheet & Plate',
      'Sanitary Seamless & Welded SS Tubing',
      'Hairline, Satin & Pickled-Passivated Finishes',
    ],
    deliverables: [
      'Cleanroom worktables, pass-through cabinets & utility sinks',
      'Conveyor safety guards, hoppers, chutes & factory louvers',
      'Custom stainless carts, floor drainage grates & wall curbing',
    ],
    applications: 'Food & beverage processing, semiconductor plants, pharma & laboratory zones',
  },
  {
    id: 'protective-coatings',
    code: '03 · SURFACE',
    tag: 'COATINGS',
    title: 'Protective Coating Systems',
    summary:
      'Controlled surface cleaning, primer adhesion, and multi-coat industrial finishing systems engineered to resist humid weather and plant abrasion.',
    materials: [
      'Red Oxide & Zinc-Rich Anti-Corrosion Primers',
      'High-Build Industrial Epoxy Intermediates',
      'UV-Stable Polyurethane & Enamel Topcoats',
    ],
    deliverables: [
      'Degreasing, mill-scale removal & mechanical surface prep',
      'Multi-pass shop prime and barrier coat application',
      'Color-coded plant safety finishes & field weld touch-up',
    ],
    applications: 'Exterior canopies, structural trusses, chemical-adjacent walkways & steel doors',
  },
  {
    id: 'site-erection',
    code: '04 · FIELD OPS',
    tag: 'ERECTION',
    title: 'Site Delivery & Erection',
    summary:
      'Coordinated transport, rigging, anchoring, plumbing, and field welding executed cleanly inside active industrial estates from Laguna to NCR.',
    materials: [
      'Engineered Chemical & Expansion Anchors',
      'High-Strength Structural Bolting',
      'Dedicated Field Welding & Alignment Rigging',
    ],
    deliverables: [
      'Sequenced shop-to-site fabrication delivery',
      'Anchored column setting, bolting, torque checks & plumbing',
      'Work-zone containment, housekeeping & final punch-list closure',
    ],
    applications: 'Operating factory retrofits, shutdown turnarounds & greenfield bay builds',
  },
]

export interface FabricatedWorkExample {
  id: 'canopy' | 'mezzanine' | 'ss304' | 'racks'
  slotKey: string
  plateCode: string
  code: string
  category: string
  title: string
  specSummary: string
  recommendedSize: string
  imageSrc: string | null
  specs: Array<{ label: string; value: string }>
}

export const FABRICATED_WORKS: FabricatedWorkExample[] = [
  {
    id: 'canopy',
    slotKey: 'work-canopy',
    plateCode: 'PLATE 01 · CANOPY',
    code: 'WORK · 01',
    category: 'Structural Steel',
    title: 'Loading Bay Canopies & Roof Trusses',
    specSummary:
      'Cantilevered or column-supported warehouse dock shelters protecting goods handling from rain and solar heat.',
    recommendedSize: '1200×750 px',
    imageSrc: resolveCompanyAsset('work-canopy'),
    specs: [
      { label: 'Frame', value: 'Wide-Flange / Tubular Truss' },
      { label: 'Finish', value: 'Epoxy Primer + Polyurethane' },
      { label: 'Install', value: 'Chemical-Anchored Base Plates' },
    ],
  },
  {
    id: 'mezzanine',
    slotKey: 'work-mezzanine',
    plateCode: 'PLATE 02 · MEZZANINE',
    code: 'WORK · 02',
    category: 'Plant Expansion',
    title: 'Steel Mezzanines, Stairs & Catwalks',
    specSummary:
      'Heavy-duty intermediate storage decks, elevated maintenance catwalks, caged ladders, and safety handrails.',
    recommendedSize: '1200×750 px',
    imageSrc: resolveCompanyAsset('work-mezzanine'),
    specs: [
      { label: 'Decking', value: 'Checkered Plate / Grating' },
      { label: 'Safety', value: 'Toe-Boards & Dual Rails' },
      { label: 'Joinery', value: 'Shop-Welded + Bolted Splices' },
    ],
  },
  {
    id: 'ss304',
    slotKey: 'work-ss304',
    plateCode: 'PLATE 03 · SS304',
    code: 'WORK · 03',
    category: 'Cleanroom & Process',
    title: 'SS304 Plant Tables, Hoppers & Guards',
    specSummary:
      'Precision TIG-welded stainless fixtures with smooth sanitary bends designed for strict production floor hygiene.',
    recommendedSize: '1200×750 px',
    imageSrc: resolveCompanyAsset('work-ss304'),
    specs: [
      { label: 'Alloy', value: '304 Stainless Steel' },
      { label: 'Weld', value: 'Continuous TIG & Ground Smooth' },
      { label: 'Use', value: 'Washdown & Cleanroom Lines' },
    ],
  },
  {
    id: 'racks',
    slotKey: 'work-racks',
    plateCode: 'PLATE 04 · UTILITY',
    code: 'WORK · 04',
    category: 'Utility & Protection',
    title: 'Pipe Racks, Bollards & Machine Guards',
    specSummary:
      'Overhead process piping supports, forklift impact barriers, and custom perimeter enclosures for critical equipment.',
    recommendedSize: '1200×750 px',
    imageSrc: resolveCompanyAsset('work-racks'),
    specs: [
      { label: 'Support', value: 'Channel & Angle Bracing' },
      { label: 'Color', value: 'Safety Yellow / Custom Spec' },
      { label: 'Field Fit', value: 'Survey-Matched Clearances' },
    ],
  },
]

export interface GalleryItem extends ShowcaseVisualSpec {
  locationTag: string
}

export const WORKSHOP_GALLERY: GalleryItem[] = [
  {
    slotKey: 'shop-welding',
    plateCode: 'FACILITY · 01',
    title: 'Structural Welding & Fit-Up Bay',
    caption: 'Heavy wide-flange assembly, SMAW/MIG structural seams & jig squareness control.',
    locationTag: 'Barandal Shop Floor',
    recommendedSize: '1200×900 px',
    diagram: 'welding',
    imageSrc: resolveCompanyAsset('shop-welding'),
  },
  {
    slotKey: 'shop-ss304-bay',
    plateCode: 'FACILITY · 02',
    title: 'SS304 Cleanroom & TIG Bench',
    caption: 'Dedicated stainless fabrication zone isolated from carbon dust for sanitary welds.',
    locationTag: 'Clean Fabrication Zone',
    recommendedSize: '1200×900 px',
    diagram: 'ss304-bay',
    imageSrc: resolveCompanyAsset('shop-ss304-bay'),
  },
  {
    slotKey: 'shop-coating',
    plateCode: 'FACILITY · 03',
    title: 'Surface Prep & Coating Stage',
    caption: 'Degreasing, primer sealing, and polyurethane topcoat curing before dispatch.',
    locationTag: 'Finishing Bay',
    recommendedSize: '1200×900 px',
    diagram: 'coating',
    imageSrc: resolveCompanyAsset('shop-coating'),
  },
  {
    slotKey: 'site-erection',
    plateCode: 'FIELD OPS · 04',
    title: 'Site Rigging & Plant Erection',
    caption: 'Anchored column installation, overhead bolting & clean industrial-park handover.',
    locationTag: 'CALABARZON & NCR Sites',
    recommendedSize: '1200×900 px',
    diagram: 'erection',
    imageSrc: resolveCompanyAsset('site-erection'),
  },
]

export const SHOP_CAPABILITIES = [
  {
    code: 'SHOP · 01',
    title: 'Layout, Shearing & Cut Prep',
    detail:
      'Shop-floor templating, angle-accurate steel section cutting, drilling, and edge beveling prior to sub-assembly.',
  },
  {
    code: 'SHOP · 02',
    title: 'Structural & Stainless Welding',
    detail:
      'Skilled SMAW, MIG, and precision TIG fabrication matched to carbon steel beams or light-gauge SS304 sheet.',
  },
  {
    code: 'SHOP · 03',
    title: 'Pre-Dispatch Trial Fit-Up',
    detail:
      'Critical assemblies and bolt-up splices are square-checked at Barandal before leaving the shop floor.',
  },
  {
    code: 'SHOP · 04',
    title: 'Dedicated Surface & Coating Bay',
    detail:
      'Controlled surface prep, primer sealing, and topcoat curing under roof so coatings arrive cured and clean.',
  },
] as const

export const QA_HSE_STANDARDS = [
  {
    label: 'Material Spec Verification',
    text: 'Steel sections, plate thicknesses, SS304 sheets, and hardware grades checked against quoted project takeoffs before cutting.',
  },
  {
    label: 'Dimensional & Weld Inspection',
    text: 'Joint alignment, plumb/level tolerances, bolt hole spacing, and visual weld continuity verified prior to priming.',
  },
  {
    label: 'Industrial Park HSE Compliance',
    text: 'Crews mobilize with complete PPE, hot-work fire blankets/extinguishers, rigging checks, and daily toolbox briefings.',
  },
  {
    label: 'Photo-Verified Handover & Warranty',
    text: 'Before-and-after site completion documentation and formal Work Acceptance & Warranty sign-off accompany every closeout.',
  },
] as const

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

export interface ExecutionPhase {
  step: string
  phaseTag: string
  title: string
  detail: string
}

export const EXECUTION_PHASES: ExecutionPhase[] = [
  {
    step: '01',
    phaseTag: 'SITE SURVEY',
    title: 'On-Site Measurement & Assessment',
    detail:
      'Field engineers inspect structural tie-ins, clearances, floor anchor zones, and plant access rules.',
  },
  {
    step: '02',
    phaseTag: 'PROPOSAL',
    title: 'Material Takeoff & Quotation',
    detail:
      'Itemized bill of quantities, steel/SS304 specs, coating scope, lead time, and transparent 12% VAT pricing.',
  },
  {
    step: '03',
    phaseTag: 'SHOP FLOOR',
    title: 'Fabrication & Trial Fit-Up',
    detail:
      'Controlled cutting, forming, structural/TIG welding, grinding, and squareness inspection at our Barandal shop.',
  },
  {
    step: '04',
    phaseTag: 'FINISHING',
    title: 'Surface Prep & Industrial Coating',
    detail:
      'Cleaning, degreasing, anti-corrosion primer, and epoxy/polyurethane topcoat curing before dispatch.',
  },
  {
    step: '05',
    phaseTag: 'HANDOVER',
    title: 'Delivery, Erection & Warranty',
    detail:
      'Rigging, bolted/anchored erection, site cleanup, before/after photo completion packet & warranty sign-off.',
  },
]

export const CORE_PILLARS = [
  {
    tag: '01 · PRECISION',
    title: 'Shop-to-Site Accuracy',
    copy: 'Assemblies are detailed and trial-fitted in Barandal so field crews bolt up fast with minimal plant disruption.',
  },
  {
    tag: '02 · WORKMANSHIP',
    title: 'Carbon Steel & SS304 Craft',
    copy: 'From heavy wide-flange structural bays to cleanroom stainless fixtures, welds and finishes match industrial specs.',
  },
  {
    tag: '03 · SITE SAFETY',
    title: 'Industrial Park Disciplined Crews',
    copy: 'Mobilization teams follow strict plant HSE protocols: hot-work safety, certified rigging, and clean work zones.',
  },
  {
    tag: '04 · ACCOUNTABILITY',
    title: 'Principal-Led Closeout',
    copy: 'Supervised directly under General Manager Elmer E. Donato through inspection, accomplishment billing, and warranty.',
  },
] as const

export const COMPANY_CREDO = {
  services: {
    code: '01 · STRATEGIC MANDATE',
    title: 'Our Services',
    text: 'As a step to overcome this challenging market, METAL-PRO was established as a strategic line of business to meet most industrial needs. We are proactive professionals always ready to assist valuable customers. We take special care to meet project specifications, industry standards and client requirements.',
  },
  philosophy: {
    code: '02 · GUIDING PRINCIPLE',
    title: 'Our Philosophy',
    text: 'At METAL-PRO, we invest time and effort and combine them with integrity and good planning, so that our clients receive quality products and excellent service.',
  },
  mission: {
    code: '03 · PURPOSE & PARTNERSHIP',
    title: 'Our Mission',
    lead: 'Communication is the key to our success. We have the ',
    highlight: 'green thumb',
    tail: ' and work with you to ensure your vision comes to fruition.',
  },
  vision: {
    code: '04 · LONG-TERM OUTLOOK',
    title: 'Our Vision',
    text: 'To be the trusted industrial steel and custom SS304 fabrication partner across CALABARZON and Metro Manila—recognized for integrity, disciplined planning, safe site erection, and enduring workmanship.',
  },
} as const
