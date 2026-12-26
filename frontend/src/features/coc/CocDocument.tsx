import type { Coc, CocAnnexPhoto, CocOrientation, CocScopeRow } from './types'
import { chunkPortraitAnnexPages, chunkPortraitScopeRows } from './coc-layout'
import { MediaThumb } from './MediaThumb'
import logo from '../../assets/mpro_document_logo.png'

/**
 * Renders a Certificate of Completion in either A4 Portrait (default, keeping
 * at most 3 before/after photo scope rows together with the signature block)
 * or A4 Landscape (3-page legacy format), matching the Playwright PDF output.
 */

const CERTIFICATE_CSS = `
.coc-doc { --red:#B3141B; --grey:#6D6E71; --line:#BFBFBF; --label:#F2F2F2; --ink:#262626;
  font-family:Calibri,Carlito,"Segoe UI",Arial,sans-serif; color:var(--ink); font-size:10.5pt; }
.coc-doc .page { background:#fff; margin:16px auto; box-shadow:0 2px 10px rgba(0,0,0,.15);
  position:relative; display:flex; flex-direction:column; box-sizing:border-box; }
.coc-doc[data-orientation="portrait"] .page { width:210mm; min-height:297mm; padding:14mm 16mm 12mm; }
.coc-doc[data-orientation="landscape"] .page { width:297mm; min-height:210mm; padding:11mm 16mm 9mm; font-size:11pt; }
.coc-doc .letterhead img { width:68mm; display:block; }
.coc-doc[data-orientation="landscape"] .letterhead img { width:62mm; }
.coc-doc .mini-head { border-bottom:2.2px solid var(--red); padding-bottom:5px; margin-bottom:5mm;
  display:flex; align-items:flex-end; justify-content:space-between; }
.coc-doc .mini-head img { width:56mm; display:block; }
.coc-doc .mini-head span { font:700 9pt Arial,sans-serif; color:var(--grey); }
.coc-doc .rule { border-top:2.2px solid var(--red); margin:8px 0 6mm; }
.coc-doc[data-orientation="landscape"] .rule { margin:8px 0 5mm; }
.coc-doc h1 { font:700 17pt Arial,sans-serif; text-align:center; margin:6mm 0 2px; letter-spacing:.3px; }
.coc-doc[data-orientation="landscape"] h1 { font-size:18pt; margin:4mm 0 2px; letter-spacing:.2px; }
.coc-doc .coc-no { text-align:center; font:700 10.5pt Arial,sans-serif; color:var(--grey); margin-bottom:8mm; }
.coc-doc[data-orientation="landscape"] .coc-no { font-weight:400; font-size:10pt; margin-bottom:6mm; }
.coc-doc table.details { width:100%; border-collapse:collapse; }
.coc-doc table.details th, .coc-doc table.details td { border:1px solid var(--line); padding:8px 11px; text-align:left; vertical-align:middle; }
.coc-doc[data-orientation="landscape"] table.details th,
.coc-doc[data-orientation="landscape"] table.details td { padding:5px 9px; }
.coc-doc table.details th { width:40mm; background:var(--label); font-size:10pt; color:#404040; }
.coc-doc .cert-box { margin:8mm 0 0; padding:12px 14px; border:1px solid var(--line); border-left:3.5px solid var(--red);
  background:#FAFAFA; line-height:1.6; text-align:justify; font-size:10.8pt; }
.coc-doc .cert { margin:5mm 0 0; line-height:1.5; text-align:justify; }
.coc-doc .summary-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:4mm; margin-top:8mm; }
.coc-doc .summary-card { border:1px solid var(--line); background:#fff; padding:8px 10px; }
.coc-doc .summary-card .k { font:700 8pt Arial,sans-serif; letter-spacing:.8px; color:var(--grey); text-transform:uppercase; }
.coc-doc .summary-card .v { font:700 11pt Arial,sans-serif; color:var(--ink); margin-top:3px; }
.coc-doc h2 { font:700 10.5pt Arial,sans-serif; color:var(--red); letter-spacing:1px;
  border-bottom:1.5px solid var(--red); padding-bottom:3px; margin:0 0 4mm; }
.coc-doc[data-orientation="landscape"] h2 { margin:5mm 0 2mm; }
.coc-doc[data-orientation="landscape"] .scope-page h2 { margin-top:0; }
.coc-doc table.scope { width:100%; border-collapse:collapse; table-layout:fixed; }
.coc-doc table.scope th, .coc-doc table.scope td { border:1px solid var(--line); padding:6px 7px; vertical-align:middle; }
.coc-doc table.scope th { background:var(--label); font-size:9.5pt; color:#404040; text-align:center; }
.coc-doc table.scope td.desc, .coc-doc table.scope td.rem { text-align:left; font-size:10pt; line-height:1.35; overflow-wrap:break-word; }
.coc-doc[data-orientation="landscape"] table.scope th, .coc-doc[data-orientation="landscape"] table.scope td { padding:6px 8px; }
.coc-doc[data-orientation="landscape"] table.scope td.desc, .coc-doc[data-orientation="landscape"] table.scope td.rem { font-size:10.5pt; }
.coc-doc table.scope td.pic { text-align:center; padding:5px; }
.coc-doc[data-orientation="portrait"] .pic-box,
.coc-doc[data-orientation="portrait"] .pic-img { height:32mm; }
.coc-doc[data-orientation="landscape"] .pic-box,
.coc-doc[data-orientation="landscape"] .pic-img { height:44mm; }
.coc-doc .pic-box { border:1.5px dashed #B5B5B5; background:#FAFAFA;
  display:flex; align-items:center; justify-content:center; color:var(--grey); font:8pt Arial,sans-serif; }
.coc-doc .pic-img { display:block; width:100%; object-fit:cover;
  border:1.5px solid var(--line); background:#FAFAFA; }
.coc-doc .annex-img { display:block; width:100%; height:100%; object-fit:cover; }
.coc-doc .sigs { display:grid; grid-template-columns:1fr 1fr; gap:18mm; margin-top:10mm; }
.coc-doc[data-orientation="landscape"] .sigs { gap:30mm; margin-top:8mm; }
.coc-doc .sigs .lbl { font-weight:700; color:var(--grey); margin-bottom:10mm; }
.coc-doc[data-orientation="landscape"] .sigs .lbl { margin-bottom:9mm; }
.coc-doc .sigs .line { border-top:1.3px solid #404040; padding-top:4px; }
.coc-doc .sigs small { display:block; color:var(--grey); font-style:italic; font-size:8.5pt; }
.coc-doc .cover-sigs { margin-top:14mm; }
.coc-doc h3 { font:700 12.5pt Arial,sans-serif; margin:0 0 3px; }
.coc-doc .annex-sub { font-size:9.5pt; color:var(--grey); border-bottom:1.5px solid var(--red); padding-bottom:4px; margin-bottom:4mm; }
.coc-doc .grid { display:grid; grid-template-columns:repeat(4,1fr); gap:3.5mm; align-items:end; }
.coc-doc[data-orientation="landscape"] .grid.g8 { grid-template-columns:repeat(8,1fr); gap:3mm; }
.coc-doc .slot { border:1.5px dashed #B5B5B5; background:#FAFAFA; display:flex; align-items:flex-end;
  justify-content:center; color:var(--grey); font:8pt Arial,sans-serif; padding-bottom:4px; overflow:hidden; text-align:center; }
.coc-doc .slot.l { aspect-ratio:4/3; }
.coc-doc[data-orientation="portrait"] .slot.p { height:40mm; }
.coc-doc[data-orientation="landscape"] .slot.p { aspect-ratio:3/4; }
.coc-doc h4.sub { font:700 9.5pt Arial,sans-serif; color:var(--red); letter-spacing:1px; margin:0 0 3mm;
  padding-bottom:2px; border-bottom:1px solid var(--line); }
.coc-doc h4.sub:not(:first-of-type) { margin-top:5mm; }
.coc-doc .annex-sigs { margin-top:8mm; }
.coc-doc[data-orientation="landscape"] .annex-sigs { margin-top:6mm; }
.coc-doc footer { margin-top:auto; border-top:1px solid var(--line); padding-top:6px;
  display:flex; justify-content:space-between; font:7.5pt Arial,sans-serif; color:var(--grey); }
@media screen and (max-width: 639px) {
  .coc-doc { padding:6px; overflow-x:hidden; }
  .coc-doc[data-orientation="portrait"] .page,
  .coc-doc[data-orientation="landscape"] .page {
    width:100%; min-height:auto; margin:8px auto; padding:12px 10px 10px; font-size:8.5pt;
  }
  .coc-doc .letterhead img { width:44mm; }
  .coc-doc[data-orientation="landscape"] .letterhead img { width:44mm; }
  .coc-doc .mini-head img { width:38mm; }
  .coc-doc h1 { font-size:12.5pt; margin:4mm 0 2px; }
  .coc-doc[data-orientation="landscape"] h1 { font-size:12.5pt; }
  .coc-doc table.details th { width:32%; font-size:8pt; padding:5px 6px; }
  .coc-doc table.details td { font-size:8pt; padding:5px 6px; word-break:break-word; }
  .coc-doc .summary-grid { grid-template-columns:1fr; gap:6px; margin-top:4mm; }
  .coc-doc .sigs { grid-template-columns:1fr; gap:14px; margin-top:6mm; }
  .coc-doc[data-orientation="landscape"] .sigs { gap:14px; margin-top:6mm; }
  .coc-doc .sigs .lbl { margin-bottom:6mm; }
  .coc-doc[data-orientation="landscape"] .sigs .lbl { margin-bottom:6mm; }
  .coc-doc .grid,
  .coc-doc[data-orientation="landscape"] .grid.g8 { grid-template-columns:repeat(2,1fr); gap:6px; }
  .coc-doc table.scope { font-size:7.5pt; table-layout:fixed; }
  .coc-doc table.scope th, .coc-doc table.scope td { padding:4px 3px; word-break:break-word; }
  .coc-doc[data-orientation="portrait"] .pic-box,
  .coc-doc[data-orientation="portrait"] .pic-img,
  .coc-doc[data-orientation="landscape"] .pic-box,
  .coc-doc[data-orientation="landscape"] .pic-img { height:20mm; }
}
@media print {
  .coc-no-print { display:none !important; }
  .coc-doc { background:#fff; }
  .coc-doc .page { margin:0; box-shadow:none; width:auto; min-height:0;
    overflow:hidden; page-break-after:always; break-after:page; }
  .coc-doc[data-orientation="portrait"] .page { height:296mm; }
  .coc-doc[data-orientation="landscape"] .page { height:209mm; }
  .coc-doc .page:last-child { page-break-after:auto; break-after:auto; }
}
`

/* Pagination helpers live in ./coc-layout.ts for clean Fast Refresh. */

function fmt(value: string | null | undefined): string {
  if (!value) return '—'
  return value
}

function fmtDate(value: string | null | undefined): string {
  if (!value) return '—'
  const d = new Date(`${value}T00:00:00`)
  if (Number.isNaN(d.getTime())) return value
  return d.toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: '2-digit' })
}

function ScopeTable({
  rows,
  orientation,
  emptyLabel = '—',
}: {
  rows: CocScopeRow[]
  orientation: CocOrientation
  emptyLabel?: string
}) {
  const colWidths =
    orientation === 'portrait'
      ? ['28%', '25%', '25%', '22%']
      : ['20%', '29%', '29%', '22%']

  const photo = (mediaId: string | null | undefined, label: string) =>
    mediaId ? (
      <MediaThumb
        mediaId={mediaId}
        alt={label}
        className="pic-img"
        fallback={<div className="pic-box">{label}</div>}
      />
    ) : (
      <div className="pic-box">{label}</div>
    )

  return (
    <table className="scope">
      <colgroup>
        {colWidths.map((w, idx) => (
          <col key={idx} style={{ width: w }} />
        ))}
      </colgroup>
      <thead>
        <tr>
          <th>Work Description</th>
          <th>Before (Picture)</th>
          <th>After (Picture)</th>
          <th>Remarks</th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td className="desc">{emptyLabel}</td>
            <td className="pic">
              <div className="pic-box">Before Photo</div>
            </td>
            <td className="pic">
              <div className="pic-box">After Photo</div>
            </td>
            <td className="rem">—</td>
          </tr>
        ) : (
          rows.map((row) => (
            <tr key={row.id}>
              <td className="desc">{row.description}</td>
              <td className="pic">{photo(row.before_photo_id, 'Before Photo')}</td>
              <td className="pic">{photo(row.after_photo_id, 'After Photo')}</td>
              <td className="rem">{row.remarks || '—'}</td>
            </tr>
          ))
        )}
      </tbody>
    </table>
  )
}

function SignatureBlock({
  preparedName,
  preparedPosition,
  verifiedName,
  verifiedPosition,
  className = '',
}: {
  preparedName: string
  preparedPosition: string
  verifiedName?: string | null
  verifiedPosition?: string | null
  className?: string
}) {
  return (
    <div className={className ? `sigs ${className}` : 'sigs'}>
      <div>
        <div className="lbl">Prepared By:</div>
        <div className="line">
          <strong>{preparedName}</strong>
          {preparedPosition && (
            <>
              <br />
              <span>{preparedPosition}</span>
            </>
          )}
          <small>Signature over printed name</small>
        </div>
      </div>
      <div>
        <div className="lbl">Verified By:</div>
        <div className="line">
          <strong>{verifiedName || 'Pending verification'}</strong>
          <br />
          <span>{verifiedPosition || ''}</span>
          <small>Signature over printed name / Date</small>
        </div>
      </div>
    </div>
  )
}

function MiniHeader({ cocNo }: { cocNo: string }) {
  return (
    <div className="mini-head">
      <img src={logo} alt="Metal-Pro" />
      <span>{cocNo}</span>
    </div>
  )
}

function DocumentFooter({
  cocNo,
  pageNo,
  totalPages,
}: {
  cocNo: string
  pageNo: number
  totalPages: number
}) {
  return (
    <footer>
      <span>METAL-PRO INDUSTRIAL PRODUCTS AND SERVICES</span>
      <span>
        {cocNo} &nbsp;|&nbsp; Page {pageNo} of {totalPages}
      </span>
    </footer>
  )
}

function AnnexSlots({
  photos,
  placeholderCount,
  slotClass,
  labelPrefix,
}: {
  photos: CocAnnexPhoto[]
  placeholderCount: number
  slotClass: 'l' | 'p'
  labelPrefix: string
}) {
  if (photos.length > 0) {
    return (
      <>
        {photos.map((p) => (
          <div key={p.id} className={`slot ${slotClass} p-0 overflow-hidden`}>
            <MediaThumb
              mediaId={p.media_id}
              alt={`${labelPrefix} photo`}
              className="annex-img"
              fallback={<span>Photo</span>}
            />
          </div>
        ))}
      </>
    )
  }
  return (
    <>
      {Array.from({ length: placeholderCount }, (_, idx) => idx + 1).map((n) => (
        <div key={n} className={`slot ${slotClass}`}>
          <span>
            {labelPrefix} {n}
          </span>
        </div>
      ))}
    </>
  )
}

export function CocDocument({
  coc,
  orientation = 'portrait',
}: {
  coc: Coc
  orientation?: CocOrientation
}) {
  const clientName = coc.client_name_snapshot ?? coc.client_name ?? '—'
  const clientAddress = coc.client_address_snapshot ?? coc.client_address ?? ''
  const preparedName = coc.prepared_by_name || '—'
  const preparedPosition = coc.prepared_by_position || ''
  const scopeRows = coc.scope_rows ?? []
  const annex = coc.annex_photos ?? []
  const facilityPhotos = annex.filter((p) => p.section === 'facility')
  const installationPhotos = annex.filter((p) => p.section !== 'facility')

  const printPageCss = `@media print { @page { size: A4 ${orientation}; margin: 0; } }`

  if (orientation === 'landscape') {
    return (
      <div className="coc-doc" data-orientation="landscape">
        <style>{CERTIFICATE_CSS}</style>
        <style>{printPageCss}</style>

        {/* PAGE 1: cover + first scope row */}
        <section className="page">
          <div className="letterhead">
            <img src={logo} alt="Metal-Pro Industrial Products and Services" />
          </div>
          <div className="rule" />
          <h1>CERTIFICATE OF COMPLETION</h1>
          <div className="coc-no">{coc.coc_no}</div>

          <table className="details">
            <tbody>
              <tr>
                <th>Customer</th>
                <td>
                  <strong>{clientName}</strong>
                  {clientAddress && (
                    <>
                      <br />
                      <span>{clientAddress}</span>
                    </>
                  )}
                </td>
              </tr>
              <tr>
                <th>COC No.</th>
                <td>
                  <strong>{coc.coc_no}</strong>
                </td>
              </tr>
              <tr>
                <th>Date</th>
                <td>{fmtDate(coc.issue_date)}</td>
              </tr>
              <tr>
                <th>Subject</th>
                <td>
                  <strong>{fmt(coc.subject)}</strong>
                </td>
              </tr>
              <tr>
                <th>Ref. PO No.</th>
                <td>
                  <strong>{fmt(coc.po_number)}</strong>
                </td>
              </tr>
            </tbody>
          </table>

          <p className="cert">
            This is to certify that as of <strong>{fmtDate(coc.completion_date)}</strong>,{' '}
            <strong>METAL-PRO INDUSTRIAL PRODUCTS AND SERVICES</strong> has completed the Project{' '}
            <strong>&ldquo;{fmt(coc.subject)}&rdquo;</strong>.
            {coc.certification_text ? ` ${coc.certification_text}` : ''}
          </p>

          <h2>SCOPE OF WORK</h2>
          <ScopeTable rows={scopeRows.slice(0, 1)} orientation="landscape" />

          <DocumentFooter cocNo={coc.coc_no} pageNo={1} totalPages={3} />
        </section>

        {/* PAGE 2: remaining scope rows + signatures */}
        <section className="page scope-page">
          <MiniHeader cocNo={coc.coc_no} />
          <h2>SCOPE OF WORK</h2>
          <ScopeTable
            rows={scopeRows.slice(1)}
            orientation="landscape"
            emptyLabel="No additional scope items"
          />

          <SignatureBlock
            preparedName={preparedName}
            preparedPosition={preparedPosition}
            verifiedName={coc.verified_by_name}
            verifiedPosition={coc.verified_by_position}
          />

          <DocumentFooter cocNo={coc.coc_no} pageNo={2} totalPages={3} />
        </section>

        {/* PAGE 3: Annex A */}
        <section className="page">
          <MiniHeader cocNo={coc.coc_no} />
          <h3>ANNEX A &ndash; PHOTO DOCUMENTATION</h3>
          <div className="annex-sub">
            {fmt(coc.subject)} &nbsp;|&nbsp; {coc.coc_no}
          </div>

          <h4 className="sub">FACILITY / AREA PHOTOS</h4>
          <div className="grid">
            <AnnexSlots
              photos={facilityPhotos}
              placeholderCount={4}
              slotClass="l"
              labelPrefix="Facility / Area Photo"
            />
          </div>

          <h4 className="sub">INSTALLATION PHOTOS</h4>
          <div className="grid g8">
            <AnnexSlots
              photos={installationPhotos}
              placeholderCount={8}
              slotClass="p"
              labelPrefix="Photo"
            />
          </div>

          <SignatureBlock
            preparedName={preparedName}
            preparedPosition={preparedPosition}
            verifiedName={coc.verified_by_name}
            verifiedPosition={coc.verified_by_position}
            className="annex-sigs"
          />

          <DocumentFooter cocNo={coc.coc_no} pageNo={3} totalPages={3} />
        </section>
      </div>
    )
  }

  // Default A4 Portrait: Page 1 cover, Page 2+ scope (<= 3 rows + signature), Final Annex A page(s)
  const scopeChunks = chunkPortraitScopeRows(scopeRows)
  const annexPages = chunkPortraitAnnexPages(facilityPhotos, installationPhotos)
  const totalPages = 1 + scopeChunks.length + annexPages.length

  return (
    <div className="coc-doc" data-orientation="portrait">
      <style>{CERTIFICATE_CSS}</style>
      <style>{printPageCss}</style>

      {/* PAGE 1: cover & certification */}
      <section className="page">
        <div className="letterhead">
          <img src={logo} alt="Metal-Pro Industrial Products and Services" />
        </div>
        <div className="rule" />
        <h1>CERTIFICATE OF COMPLETION</h1>
        <div className="coc-no">{coc.coc_no}</div>

        <table className="details">
          <tbody>
            <tr>
              <th>Customer</th>
              <td>
                <strong>{clientName}</strong>
                {clientAddress && (
                  <>
                    <br />
                    <span>{clientAddress}</span>
                  </>
                )}
              </td>
            </tr>
            <tr>
              <th>COC No.</th>
              <td>
                <strong>{coc.coc_no}</strong>
              </td>
            </tr>
            <tr>
              <th>Date Issued</th>
              <td>{fmtDate(coc.issue_date)}</td>
            </tr>
            <tr>
              <th>Completion Date</th>
              <td>{fmtDate(coc.completion_date)}</td>
            </tr>
            <tr>
              <th>Subject</th>
              <td>
                <strong>{fmt(coc.subject)}</strong>
              </td>
            </tr>
            <tr>
              <th>Ref. PO No.</th>
              <td>
                <strong>{fmt(coc.po_number)}</strong>
              </td>
            </tr>
          </tbody>
        </table>

        <div className="cert-box">
          This is to certify that as of <strong>{fmtDate(coc.completion_date)}</strong>,{' '}
          <strong>METAL-PRO INDUSTRIAL PRODUCTS AND SERVICES</strong> has satisfactorily completed
          the Project <strong>&ldquo;{fmt(coc.subject)}&rdquo;</strong> in accordance with approved
          specifications and quality standards.
          {coc.certification_text ? ` ${coc.certification_text}` : ''}
        </div>

        <div className="summary-grid">
          <div className="summary-card">
            <div className="k">Scope Items</div>
            <div className="v">{scopeRows.length}</div>
          </div>
          <div className="summary-card">
            <div className="k">Annex Photos</div>
            <div className="v">{annex.length}</div>
          </div>
          <div className="summary-card">
            <div className="k">Prepared By</div>
            <div className="v">{preparedName}</div>
          </div>
        </div>

        <SignatureBlock
          preparedName={preparedName}
          preparedPosition={preparedPosition}
          verifiedName={coc.verified_by_name}
          verifiedPosition={coc.verified_by_position}
          className="cover-sigs"
        />

        <DocumentFooter cocNo={coc.coc_no} pageNo={1} totalPages={totalPages} />
      </section>

      {/* PAGE 2+: scope pages (<= 3 before/after photo rows together with signature) */}
      {scopeChunks.map((chunk, idx) => (
        <section key={`scope-${idx}`} className="page scope-page">
          <MiniHeader cocNo={coc.coc_no} />
          <h2>{chunk.isContinuation ? 'SCOPE OF WORK (CONTINUED)' : 'SCOPE OF WORK'}</h2>
          <ScopeTable rows={chunk.rows} orientation="portrait" />

          {chunk.showSigs && (
            <SignatureBlock
              preparedName={preparedName}
              preparedPosition={preparedPosition}
              verifiedName={coc.verified_by_name}
              verifiedPosition={coc.verified_by_position}
            />
          )}

          <DocumentFooter cocNo={coc.coc_no} pageNo={2 + idx} totalPages={totalPages} />
        </section>
      ))}

      {/* FINAL PAGE(S): Annex A */}
      {annexPages.map((ap, idx) => {
        const pageNo = 2 + scopeChunks.length + idx
        const showFacility = ap.usePlaceholders || ap.facilityPhotos.length > 0
        const showInstallation = ap.usePlaceholders || ap.installationPhotos.length > 0
        const isLastAnnex = idx === annexPages.length - 1

        return (
          <section key={`annex-${idx}`} className="page">
            <MiniHeader cocNo={coc.coc_no} />
            <h3>
              {ap.isContinuation
                ? 'ANNEX A – PHOTO DOCUMENTATION (CONTINUED)'
                : 'ANNEX A – PHOTO DOCUMENTATION'}
            </h3>
            <div className="annex-sub">
              {fmt(coc.subject)} &nbsp;|&nbsp; {coc.coc_no}
            </div>

            {showFacility && (
              <>
                <h4 className="sub">FACILITY / AREA PHOTOS</h4>
                <div className="grid">
                  <AnnexSlots
                    photos={ap.facilityPhotos}
                    placeholderCount={ap.usePlaceholders ? 4 : 0}
                    slotClass="l"
                    labelPrefix="Facility / Area Photo"
                  />
                </div>
              </>
            )}

            {showInstallation && (
              <>
                <h4 className="sub">INSTALLATION PHOTOS</h4>
                <div className="grid">
                  <AnnexSlots
                    photos={ap.installationPhotos}
                    placeholderCount={ap.usePlaceholders ? 8 : 0}
                    slotClass="p"
                    labelPrefix="Photo"
                  />
                </div>
              </>
            )}

            {isLastAnnex && (
              <SignatureBlock
                preparedName={preparedName}
                preparedPosition={preparedPosition}
                verifiedName={coc.verified_by_name}
                verifiedPosition={coc.verified_by_position}
                className="annex-sigs"
              />
            )}

            <DocumentFooter cocNo={coc.coc_no} pageNo={pageNo} totalPages={totalPages} />
          </section>
        )
      })}
    </div>
  )
}
