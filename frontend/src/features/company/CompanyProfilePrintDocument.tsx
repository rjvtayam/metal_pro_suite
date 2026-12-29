import letterhead from '../../assets/mpro_document_logo.png'
import { IconAward, IconCheck, IconShield } from '../landing/LandingIcons'
import {
  CAPABILITY_PILLARS,
  COMPANY_CREDO,
  COMPANY_PROFILE_INFO,
  CORE_PILLARS,
  EXECUTION_PHASES,
  FABRICATED_WORKS,
  HERO_SHOWCASE,
  INDUSTRY_SECTORS,
  QA_HSE_STANDARDS,
  SHOP_CAPABILITIES,
  WORKSHOP_GALLERY,
} from './companyProfileData'
import { ShowcaseImageFrame } from './ShowcaseImageFrame'

/**
 * Route-scoped A4 Portrait print stylesheet (18mm normal margins).
 * Mounted only while CompanyProfilePage renders so COC landscape/portrait
 * print orientation rules elsewhere in the suite remain unaffected.
 */
const COMPANY_PROFILE_PRINT_CSS = `
@media print {
  @page {
    size: A4 portrait;
    margin: 18mm;
  }
  html, body {
    background: #ffffff !important;
    margin: 0 !important;
    padding: 0 !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
  }
}

.cp-print-doc {
  --mp-red: #b3141b;
  --mp-red-dark: #8d1016;
  --mp-ink: #1e2024;
  --mp-steel: #5b5e64;
  --mp-line: #cbd5e1;
  --mp-soft: #f8fafc;
  --mp-label: #f1f3f6;
  font-family: 'Segoe UI', Calibri, Carlito, Arial, sans-serif;
  color: var(--mp-ink);
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

.cp-print-page {
  width: 100%;
  height: 252mm;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  background: #ffffff;
  page-break-after: always;
  break-after: page;
}

.cp-print-page:last-child {
  page-break-after: auto;
  break-after: auto;
}

.cp-print-card {
  break-inside: avoid;
  page-break-inside: avoid;
}
`

function PrintContinuationHeader({ sectionLabel }: { sectionLabel: string }) {
  return (
    <div className="flex items-end justify-between border-b-[1.5px] border-[#b3141b] pb-1.5">
      <div className="flex items-center gap-2.5">
        <img src={letterhead} alt={COMPANY_PROFILE_INFO.legalName} className="h-[8mm] w-auto" />
      </div>
      <div className="text-right">
        <div className="font-mono text-[7.2pt] font-bold uppercase tracking-[0.15em] text-[#b3141b]">
          {sectionLabel}
        </div>
        <div className="font-mono text-[6.5pt] text-[#5b5e64]">
          {COMPANY_PROFILE_INFO.legalName} · Barandal, Calamba, Laguna
        </div>
      </div>
    </div>
  )
}

function PrintPageFooter({ pageNumber, totalPages }: { pageNumber: number; totalPages: number }) {
  return (
    <footer className="mt-auto flex items-center justify-between border-t border-[#cbd5e1] pt-2 font-mono text-[7pt] text-[#5b5e64]">
      <span>
        {COMPANY_PROFILE_INFO.legalName} · {COMPANY_PROFILE_INFO.phoneDisplay} ·{' '}
        {COMPANY_PROFILE_INFO.emailDisplay}
      </span>
      <span className="font-bold text-[#1e2024]">
        Page {pageNumber} of {totalPages}
      </span>
    </footer>
  )
}

export function CompanyProfilePrintDocument() {
  const totalPages = 4

  return (
    <div className="cp-print-doc hidden print:block" aria-label="Printable Company Profile A4 Document">
      <style>{COMPANY_PROFILE_PRINT_CSS}</style>

      {/* =================================================== PAGE 1: LETTERHEAD, DOSSIER & ABOUT */}
      <article className="cp-print-page">
        <div>
          {/* Official Letterhead Masthead */}
          <div className="flex items-end justify-between border-b-[2.2px] border-[#b3141b] pb-3">
            <img
              src={letterhead}
              alt={COMPANY_PROFILE_INFO.legalName}
              className="h-[13mm] w-auto"
            />
            <div className="text-right">
              <div className="font-mono text-[8.5pt] font-extrabold uppercase tracking-[0.16em] text-[#b3141b]">
                Company Profile &amp; Capability Statement
              </div>
              <div className="mt-0.5 font-mono text-[7pt] font-semibold uppercase tracking-[0.12em] text-[#5b5e64]">
                Ref: MP-CP-2026 · Barandal Fabrication Hub · Calamba, Laguna
              </div>
            </div>
          </div>

          {/* Executive Headline */}
          <div className="mt-4">
            <div className="font-mono text-[7.5pt] font-bold uppercase tracking-[0.18em] text-[#b3141b]">
              Corporate Profile · Industrial Fabrication &amp; Site Engineering
            </div>
            <h1 className="mt-1 text-[17pt] font-extrabold leading-[1.12] tracking-tight text-[#141519]">
              Industrial Steel Fabrication, Custom SS304 &amp; Site Erection.
            </h1>
            <p className="mt-1.5 text-[9pt] leading-[1.45] text-[#4b5563]">
              <strong className="font-bold text-[#141519]">{COMPANY_PROFILE_INFO.legalName}</strong>{' '}
              engineers, fabricates, coats, and installs heavy structural steelwork and custom
              stainless steel systems for manufacturing plants, industrial parks, logistics bays, and
              commercial facilities across CALABARZON and Metro Manila.
            </p>
          </div>

          {/* Visual Plate + Official Corporate Dossier Table */}
          <div className="mt-3.5 grid grid-cols-12 items-stretch gap-3.5">
            <div className="col-span-6 flex flex-col justify-between">
              <ShowcaseImageFrame
                imageSrc={HERO_SHOWCASE.imageSrc}
                alt={HERO_SHOWCASE.title}
                plateCode={HERO_SHOWCASE.plateCode}
                caption={HERO_SHOWCASE.caption}
                diagram={HERO_SHOWCASE.diagram}
                aspectClass="h-[46mm]"
                eager
                printClean
              />
              <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
                {[
                  ['4 Trades', 'Steel · SS304 · Coat'],
                  ['Barandal HQ', 'Calamba, Laguna'],
                  ['NCR + South', 'Dispatch Corridor'],
                ].map(([title, sub]) => (
                  <div
                    key={title}
                    className="rounded-md border border-[#cbd5e1] bg-[#f8fafc] px-1.5 py-1.5"
                  >
                    <div className="text-[8pt] font-extrabold text-[#141519]">{title}</div>
                    <div className="font-mono text-[6.5pt] text-[#5b5e64]">{sub}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="col-span-6 cp-print-card">
              <div className="overflow-hidden rounded-lg border border-[#cbd5e1]">
                <div className="flex items-center justify-between border-b border-[#cbd5e1] bg-[#141519] px-3 py-1.5 text-white">
                  <span className="font-mono text-[7.5pt] font-bold uppercase tracking-[0.14em]">
                    Official Vendor Dossier
                  </span>
                  <span className="font-mono text-[6.8pt] text-emerald-300">
                    Plus Code: {COMPANY_PROFILE_INFO.plusCode}
                  </span>
                </div>
                <table className="w-full border-collapse text-[7.8pt]">
                  <tbody>
                    {[
                      ['Trade Name', COMPANY_PROFILE_INFO.legalName],
                      [
                        'Management',
                        `${COMPANY_PROFILE_INFO.generalManager} (${COMPANY_PROFILE_INFO.managerTitle})`,
                      ],
                      ['Fabrication Yard', COMPANY_PROFILE_INFO.operationsAddress],
                      ['Corporate Office', COMPANY_PROFILE_INFO.registeredAddress],
                      ['Telefax / Direct', COMPANY_PROFILE_INFO.phoneDisplay],
                      ['RFQ & Admin Email', COMPANY_PROFILE_INFO.emailDisplay],
                      ['Operating Hours', COMPANY_PROFILE_INFO.operatingHours],
                    ].map(([label, value]) => (
                      <tr key={label} className="border-t border-[#e2e8f0] first:border-t-0">
                        <th className="w-[31%] bg-[#f1f3f6] px-2.5 py-1.5 text-left align-top font-mono text-[7pt] font-bold uppercase tracking-wide text-[#475569]">
                          {label}
                        </th>
                        <td className="bg-white px-2.5 py-1.5 align-top font-medium leading-[1.35] text-[#1e2024]">
                          {value}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* About Metal-Pro: Our Services Mandate */}
          <div className="mt-3.5">
            <div className="flex items-center justify-between gap-2 border-b border-[#cbd5e1] pb-1">
              <span className="font-mono text-[7pt] font-bold uppercase tracking-[0.14em] text-[#b3141b]">
                About Metal-Pro · Raw Steel to Final Handover
              </span>
              <span className="shrink-0 font-mono text-[6.8pt] font-semibold text-[#5b5e64]">
                Corporate Mandate &amp; Credo
              </span>
            </div>

            <div className="cp-print-card mt-2.5 rounded-lg border border-[#cbd5e1] border-l-[3.5px] border-l-[#b3141b] bg-[#f8fafc] px-3.5 py-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[7.5pt] font-bold uppercase tracking-[0.16em] text-[#b3141b]">
                  {COMPANY_CREDO.services.title}
                </span>
                <span className="font-mono text-[6.8pt] font-semibold text-[#5b5e64]">
                  {COMPANY_CREDO.services.code}
                </span>
              </div>
              <p className="mt-1 text-[8.8pt] leading-[1.45] text-[#1e2024]">
                {COMPANY_CREDO.services.text}
              </p>
            </div>

            {/* Philosophy · Mission · Vision Executive Triad */}
            <div className="mt-2.5 grid grid-cols-3 gap-2.5">
              <div className="cp-print-card flex flex-col justify-between rounded-lg border border-[#cbd5e1] border-t-[2.5px] border-t-[#b3141b] bg-white p-3">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[7.5pt] font-bold uppercase tracking-[0.15em] text-[#b3141b]">
                      {COMPANY_CREDO.philosophy.title}
                    </span>
                    <span className="font-mono text-[7pt] font-semibold text-[#5b5e64]">01</span>
                  </div>
                  <p className="mt-1.5 text-[8.4pt] leading-[1.42] text-[#1e2024]">
                    {COMPANY_CREDO.philosophy.text}
                  </p>
                </div>
                <div className="mt-2 border-t border-[#e2e8f0] pt-1 font-mono text-[6.8pt] font-semibold uppercase tracking-wider text-[#5b5e64]">
                  Integrity &amp; Planning
                </div>
              </div>

              <div className="cp-print-card flex flex-col justify-between rounded-lg border border-[#cbd5e1] border-t-[2.5px] border-t-[#141519] bg-white p-3">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[7.5pt] font-bold uppercase tracking-[0.15em] text-[#b3141b]">
                      {COMPANY_CREDO.mission.title}
                    </span>
                    <span className="font-mono text-[7pt] font-semibold text-[#5b5e64]">02</span>
                  </div>
                  <p className="mt-1.5 text-[8.4pt] leading-[1.42] text-[#1e2024]">
                    {COMPANY_CREDO.mission.lead}
                    <em className="font-semibold italic text-[#b3141b]">
                      {COMPANY_CREDO.mission.highlight}
                    </em>
                    {COMPANY_CREDO.mission.tail}
                  </p>
                </div>
                <div className="mt-2 border-t border-[#e2e8f0] pt-1 font-mono text-[6.8pt] font-semibold uppercase tracking-wider text-[#5b5e64]">
                  Communication &amp; Delivery
                </div>
              </div>

              <div className="cp-print-card flex flex-col justify-between rounded-lg border border-[#cbd5e1] border-t-[2.5px] border-t-[#b3141b] bg-white p-3">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[7.5pt] font-bold uppercase tracking-[0.15em] text-[#b3141b]">
                      {COMPANY_CREDO.vision.title}
                    </span>
                    <span className="font-mono text-[7pt] font-semibold text-[#5b5e64]">03</span>
                  </div>
                  <p className="mt-1.5 text-[8.4pt] leading-[1.42] text-[#1e2024]">
                    {COMPANY_CREDO.vision.text}
                  </p>
                </div>
                <div className="mt-2 border-t border-[#e2e8f0] pt-1 font-mono text-[6.8pt] font-semibold uppercase tracking-wider text-[#5b5e64]">
                  Regional Industrial Leadership
                </div>
              </div>
            </div>
          </div>
        </div>

        <PrintPageFooter pageNumber={1} totalPages={totalPages} />
      </article>

      {/* =================================================== PAGE 2: ALL 4 TRADE DISCIPLINES + CORE PILLARS */}
      <article className="cp-print-page">
        <div>
          <PrintContinuationHeader sectionLabel="Core Trade Scope & Contractor Standards" />

          <div className="mt-2.5">
            <div className="font-mono text-[7.2pt] font-bold uppercase tracking-[0.16em] text-[#b3141b]">
              Core Trade Scope · All Four Disciplines
            </div>
            <h2 className="mt-0.5 text-[13pt] font-extrabold tracking-tight text-[#141519]">
              Specialized Fabrication, Coating &amp; Field Erection
            </h2>
            <p className="mt-0.5 text-[8pt] leading-[1.35] text-[#4b5563]">
              Complete scope specifications, approved metal grades, and plant deliverables across all
              four Metal-Pro operating disciplines.
            </p>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2.5">
            {CAPABILITY_PILLARS.map((cap) => (
              <div
                key={cap.id}
                className="cp-print-card flex flex-col justify-between rounded-lg border border-[#cbd5e1] border-t-[2.5px] border-t-[#b3141b] bg-white p-2.5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[6.8pt] font-bold uppercase tracking-[0.14em] text-[#b3141b]">
                      {cap.code}
                    </span>
                    <span className="rounded border border-[#cbd5e1] bg-[#f1f3f6] px-1.5 py-0.5 font-mono text-[6.2pt] font-bold uppercase tracking-wider text-[#1e2024]">
                      {cap.tag}
                    </span>
                  </div>
                  <h3 className="mt-0.5 text-[9.6pt] font-extrabold tracking-tight text-[#141519]">
                    {cap.title}
                  </h3>
                  <p className="mt-0.5 text-[7.4pt] leading-[1.3] text-[#4b5563]">{cap.summary}</p>

                  <div className="mt-1.5 space-y-1.5 border-t border-[#e2e8f0] pt-1.5">
                    <div>
                      <div className="font-mono text-[6.4pt] font-bold uppercase tracking-[0.12em] text-[#5b5e64]">
                        Materials &amp; Steel Grades
                      </div>
                      <ul className="mt-0.5 space-y-0.5">
                        {cap.materials.map((item) => (
                          <li
                            key={item}
                            className="flex items-start gap-1.5 text-[7.2pt] leading-[1.25] text-[#1e2024]"
                          >
                            <IconCheck className="mt-0.5 h-2.5 w-2.5 shrink-0 text-[#b3141b]" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <div className="font-mono text-[6.4pt] font-bold uppercase tracking-[0.12em] text-[#5b5e64]">
                        Shop &amp; Site Deliverables
                      </div>
                      <ul className="mt-0.5 space-y-0.5">
                        {cap.deliverables.map((item) => (
                          <li
                            key={item}
                            className="flex items-start gap-1.5 text-[7.2pt] leading-[1.25] text-[#1e2024]"
                          >
                            <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-[#b3141b]" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>

                <div className="mt-1.5 rounded border border-[#e2e8f0] bg-[#f8fafc] px-2 py-1">
                  <div className="font-mono text-[6.2pt] font-bold uppercase tracking-wider text-[#5b5e64]">
                    Target Facility Applications
                  </div>
                  <div className="mt-0.5 text-[7.1pt] font-semibold leading-[1.25] text-[#141519]">
                    {cap.applications}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Core Contractor Standards */}
          <div className="mt-2.5">
            <div className="flex items-center justify-between border-b border-[#cbd5e1] pb-1">
              <span className="font-mono text-[7pt] font-bold uppercase tracking-[0.15em] text-[#b3141b]">
                Contractor Operating Standards
              </span>
              <span className="font-mono text-[6.5pt] text-[#5b5e64]">
                Direct General Manager Oversight
              </span>
            </div>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {CORE_PILLARS.map((pillar) => (
                <div
                  key={pillar.tag}
                  className="cp-print-card flex items-start gap-2 rounded-lg border border-[#cbd5e1] bg-[#f8fafc] p-2"
                >
                  <IconShield className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#b3141b]" />
                  <div>
                    <div className="font-mono text-[6.4pt] font-bold uppercase tracking-[0.12em] text-[#b3141b]">
                      {pillar.tag}
                    </div>
                    <div className="text-[8.2pt] font-extrabold text-[#141519]">{pillar.title}</div>
                    <p className="mt-0.5 text-[7pt] leading-[1.26] text-[#4b5563]">{pillar.copy}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <PrintPageFooter pageNumber={2} totalPages={totalPages} />
      </article>

      {/* =================================================== PAGE 3: FABRICATED WORKS & VISUAL GALLERY */}
      <article className="cp-print-page">
        <div>
          <PrintContinuationHeader sectionLabel="Representative Fabricated Works & Operations Gallery" />

          <div className="mt-2.5">
            <div className="font-mono text-[7.2pt] font-bold uppercase tracking-[0.16em] text-[#b3141b]">
              Representative Fabricated Works
            </div>
            <h2 className="mt-0.5 text-[12.5pt] font-extrabold tracking-tight text-[#141519]">
              What We Build &amp; Install for Industrial Facilities
            </h2>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-2.5">
            {FABRICATED_WORKS.map((work) => (
              <div
                key={work.id}
                className="cp-print-card flex flex-col justify-between rounded-lg border border-[#cbd5e1] bg-white p-2"
              >
                <div>
                  <ShowcaseImageFrame
                    imageSrc={work.imageSrc}
                    alt={work.title}
                    plateCode={work.plateCode}
                    caption={work.category}
                    diagram={work.id}
                    aspectClass="h-[28mm]"
                    eager
                    printClean
                  />
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <span className="font-mono text-[6.8pt] font-bold uppercase tracking-[0.14em] text-[#b3141b]">
                      {work.code}
                    </span>
                    <span className="rounded border border-[#cbd5e1] bg-[#f8fafc] px-1.5 py-0.5 font-mono text-[6.3pt] font-semibold text-[#5b5e64]">
                      {work.category}
                    </span>
                  </div>
                  <h3 className="mt-0.5 text-[9pt] font-extrabold leading-tight text-[#141519]">
                    {work.title}
                  </h3>
                  <p className="mt-0.5 text-[7.4pt] leading-[1.32] text-[#4b5563]">
                    {work.specSummary}
                  </p>
                </div>

                <dl className="mt-1.5 space-y-0.5 border-t border-[#e2e8f0] pt-1 text-[7.1pt]">
                  {work.specs.map((sp) => (
                    <div key={sp.label} className="flex items-center justify-between gap-2">
                      <dt className="font-mono uppercase text-[#5b5e64]">{sp.label}</dt>
                      <dd className="text-right font-semibold text-[#1e2024]">{sp.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>

          {/* Workshop & Field Operations Gallery */}
          <div className="mt-2.5">
            <div className="flex items-end justify-between border-b border-[#cbd5e1] pb-1">
              <div>
                <div className="font-mono text-[7pt] font-bold uppercase tracking-[0.16em] text-[#b3141b]">
                  Workshop &amp; Site Operations Gallery
                </div>
                <h2 className="text-[11pt] font-extrabold tracking-tight text-[#141519]">
                  Inside the Barandal Shop &amp; Active Field Erection
                </h2>
              </div>
              <span className="font-mono text-[6.5pt] font-bold uppercase tracking-wider text-[#5b5e64]">
                Calamba Facility Plates
              </span>
            </div>

            <div className="mt-2 grid grid-cols-4 gap-2">
              {WORKSHOP_GALLERY.map((item) => (
                <div
                  key={item.slotKey}
                  className="cp-print-card rounded-lg border border-[#cbd5e1] bg-[#f8fafc] p-1.5"
                >
                  <ShowcaseImageFrame
                    imageSrc={item.imageSrc}
                    alt={item.title}
                    plateCode={item.plateCode}
                    caption={item.locationTag}
                    diagram={item.diagram}
                    aspectClass="h-[21mm]"
                    eager
                    printClean
                  />
                  <div className="mt-1.5 font-mono text-[6pt] font-bold uppercase tracking-[0.12em] text-[#b3141b]">
                    {item.locationTag}
                  </div>
                  <h3 className="mt-0.5 text-[7.6pt] font-extrabold leading-tight text-[#141519]">
                    {item.title}
                  </h3>
                  <p className="mt-0.5 text-[6.7pt] leading-[1.28] text-[#4b5563]">{item.caption}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <PrintPageFooter pageNumber={3} totalPages={totalPages} />
      </article>

      {/* =================================================== PAGE 4: SHOP, QA/HSE, EXECUTION & RFQ */}
      <article className="cp-print-page">
        <div>
          <PrintContinuationHeader sectionLabel="Shop Strength, QA/QC Standards & Direct Inquiry Desk" />

          {/* Shop Capabilities + QA/QC & HSE Accreditation */}
          <div className="mt-2.5 grid grid-cols-12 gap-2.5">
            <div className="col-span-6">
              <div className="font-mono text-[7pt] font-bold uppercase tracking-[0.16em] text-[#b3141b]">
                Barandal Fabrication Yard
              </div>
              <h2 className="mt-0.5 text-[10.8pt] font-extrabold tracking-tight text-[#141519]">
                Shop-Floor Capabilities &amp; Prep
              </h2>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                {SHOP_CAPABILITIES.map((item) => (
                  <div
                    key={item.code}
                    className="cp-print-card rounded-lg border border-[#cbd5e1] bg-[#f8fafc] p-2"
                  >
                    <div className="font-mono text-[6.4pt] font-bold uppercase tracking-[0.14em] text-[#b3141b]">
                      {item.code}
                    </div>
                    <h3 className="mt-0.5 text-[8pt] font-extrabold leading-tight text-[#141519]">
                      {item.title}
                    </h3>
                    <p className="mt-0.5 text-[7pt] leading-[1.28] text-[#4b5563]">{item.detail}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="col-span-6 cp-print-card rounded-lg border border-[#cbd5e1] border-t-[2.5px] border-t-[#141519] bg-[#f8fafc] p-2.5">
              <div className="flex items-center justify-between border-b border-[#cbd5e1] pb-1">
                <div>
                  <div className="font-mono text-[6.6pt] font-bold uppercase tracking-[0.14em] text-[#b3141b]">
                    QA/QC · Plant Safety · Accreditation
                  </div>
                  <h3 className="text-[10pt] font-extrabold text-[#141519]">
                    Quality &amp; Site Safety Commitment
                  </h3>
                </div>
                <IconShield className="h-4 w-4 text-[#b3141b]" />
              </div>

              <ul className="mt-1.5 space-y-1">
                {QA_HSE_STANDARDS.map((std) => (
                  <li key={std.label} className="flex items-start gap-1.5">
                    <IconCheck className="mt-0.5 h-3 w-3 shrink-0 text-[#b3141b]" />
                    <div>
                      <div className="text-[7.6pt] font-bold leading-tight text-[#141519]">
                        {std.label}
                      </div>
                      <p className="text-[6.9pt] leading-[1.26] text-[#4b5563]">{std.text}</p>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="mt-1.5 border-t border-[#cbd5e1] pt-1.5">
                <div className="font-mono text-[6.3pt] font-bold uppercase tracking-[0.14em] text-[#5b5e64]">
                  Vendor Procurement Readiness
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {COMPANY_PROFILE_INFO.vendorHighlights.map((vh) => (
                    <span
                      key={vh}
                      className="rounded border border-[#cbd5e1] bg-white px-1.5 py-0.5 text-[6.6pt] font-medium text-[#1e2024]"
                    >
                      {vh}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 5-Phase Execution Flow */}
          <div className="mt-2.5">
            <div className="border-b border-[#cbd5e1] pb-0.5">
              <div className="font-mono text-[7pt] font-bold uppercase tracking-[0.16em] text-[#b3141b]">
                Project Execution Workflow
              </div>
              <h2 className="text-[10.8pt] font-extrabold tracking-tight text-[#141519]">
                Five Disciplined Phases from Site Survey to Warranty
              </h2>
            </div>

            <div className="mt-1.5 grid grid-cols-5 gap-1.5">
              {EXECUTION_PHASES.map((item) => (
                <div
                  key={item.step}
                  className="cp-print-card rounded-lg border border-[#cbd5e1] bg-white p-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex h-4.5 w-4.5 items-center justify-center rounded bg-[#b3141b] font-mono text-[7pt] font-extrabold text-white">
                      {item.step}
                    </span>
                    <span className="font-mono text-[6pt] font-bold uppercase tracking-wider text-[#5b5e64]">
                      {item.phaseTag}
                    </span>
                  </div>
                  <h3 className="mt-1 text-[7.8pt] font-extrabold leading-tight text-[#141519]">
                    {item.title}
                  </h3>
                  <p className="mt-0.5 text-[6.8pt] leading-[1.26] text-[#4b5563]">{item.detail}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Industries Served */}
          <div className="mt-2.5">
            <div className="font-mono text-[7pt] font-bold uppercase tracking-[0.16em] text-[#b3141b]">
              Industries Served
            </div>
            <div className="mt-1 grid grid-cols-4 gap-1.5">
              {INDUSTRY_SECTORS.map((sec) => (
                <div
                  key={sec.code}
                  className="cp-print-card rounded-lg border border-[#cbd5e1] bg-[#f8fafc] p-2"
                >
                  <div className="font-mono text-[6.4pt] font-bold uppercase tracking-[0.14em] text-[#b3141b]">
                    {sec.code}
                  </div>
                  <h3 className="mt-0.5 text-[8pt] font-extrabold leading-tight text-[#141519]">
                    {sec.name}
                  </h3>
                  <p className="mt-0.5 text-[6.9pt] leading-[1.26] text-[#4b5563]">{sec.focus}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Direct Inquiry, Coverage & Executive Endorsement */}
          <div className="cp-print-card mt-2.5 rounded-lg border border-[#cbd5e1] border-t-[3px] border-t-[#b3141b] bg-[#f8fafc] p-2.5">
            <div className="grid grid-cols-12 items-start gap-2.5">
              <div className="col-span-7">
                <div className="font-mono text-[6.8pt] font-bold uppercase tracking-[0.16em] text-[#b3141b]">
                  Direct RFQ &amp; Site Survey Contact Desk
                </div>
                <div className="mt-0.5 text-[9.5pt] font-extrabold text-[#141519]">
                  {COMPANY_PROFILE_INFO.legalName}
                </div>
                <div className="mt-0.5 space-y-0.5 text-[7.3pt] leading-[1.3] text-[#1e2024]">
                  <div>
                    <strong>Fabrication Shop:</strong> {COMPANY_PROFILE_INFO.operationsAddress}
                  </div>
                  <div>
                    <strong>Registered Office:</strong> {COMPANY_PROFILE_INFO.registeredAddress}
                  </div>
                  <div className="font-mono text-[7pt]">
                    <strong>Telefax:</strong> {COMPANY_PROFILE_INFO.phoneDisplay} ·{' '}
                    <strong>Email:</strong> {COMPANY_PROFILE_INFO.emailDisplay} ·{' '}
                    <strong>Hours:</strong> {COMPANY_PROFILE_INFO.operatingHours}
                  </div>
                </div>
              </div>

              <div className="col-span-5 flex flex-col justify-between border-l border-[#cbd5e1] pl-2.5">
                <div>
                  <div className="font-mono text-[6.4pt] font-bold uppercase tracking-[0.14em] text-[#5b5e64]">
                    Active Dispatch Corridors
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {COMPANY_PROFILE_INFO.coverageZones.map((zone) => (
                      <span
                        key={zone}
                        className="rounded border border-[#cbd5e1] bg-white px-1.5 py-0.5 text-[6.5pt] font-medium text-[#1e2024]"
                      >
                        {zone}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-1.5 flex items-center gap-2 border-t border-[#cbd5e1] pt-1.5">
                  <span className="flex h-5.5 w-5.5 shrink-0 items-center justify-center rounded-full bg-[#f8e9ea] text-[#b3141b]">
                    <IconAward className="h-3 w-3" />
                  </span>
                  <div>
                    <div className="text-[7.8pt] font-extrabold text-[#141519]">
                      {COMPANY_PROFILE_INFO.generalManager}
                    </div>
                    <div className="font-mono text-[6.4pt] text-[#5b5e64]">
                      {COMPANY_PROFILE_INFO.managerTitle} · Barandal, Calamba HQ
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <PrintPageFooter pageNumber={4} totalPages={totalPages} />
      </article>
    </div>
  )
}
