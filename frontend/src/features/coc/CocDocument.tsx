import type { Coc } from './types'
import { MediaThumb } from './MediaThumb'
import logo from '../../assets/mpro_document_logo.png'

/**
 * Renders a Certificate of Completion in the exact layout of
 * SAMPLE FILES FORMAT/Metal-Pro_COC_Format.html, with the stored data
 * substituted in place of the sample's [bracketed] placeholders.
 *
 * "Download" is provided via the browser's print dialog (Save as PDF),
 * matching the sample's toolbar button.
 */

const CERTIFICATE_CSS = `
.coc-doc { --red:#B3141B; --grey:#6D6E71; --line:#BFBFBF; --label:#F2F2F2; --ink:#262626;
  font-family:Calibri,Carlito,"Segoe UI",Arial,sans-serif; color:var(--ink); font-size:11pt; }
.coc-doc .page { width:297mm; min-height:210mm; margin:16px auto; background:#fff;
  padding:11mm 16mm 9mm; box-shadow:0 2px 10px rgba(0,0,0,.15); position:relative;
  display:flex; flex-direction:column; }
.coc-doc .letterhead img { width:62mm; display:block; }
.coc-doc .mini-head { border-bottom:2.2px solid var(--red); padding-bottom:5px; margin-bottom:4mm; }
.coc-doc .mini-head img { width:62mm; display:block; }
.coc-doc .rule { border-top:2.2px solid var(--red); margin:8px 0 5mm; }
.coc-doc h1 { font:700 18pt Arial,sans-serif; text-align:center; margin:4mm 0 2px; letter-spacing:.2px; }
.coc-doc .coc-no { text-align:center; font:10pt Arial,sans-serif; color:var(--grey); margin-bottom:6mm; }
.coc-doc table.details { width:100%; border-collapse:collapse; }
.coc-doc table.details th, .coc-doc table.details td { border:1px solid var(--line); padding:5px 9px; text-align:left; vertical-align:middle; }
.coc-doc table.details th { width:40mm; background:var(--label); font-size:10.5pt; color:#404040; }
.coc-doc .cert { margin:5mm 0 0; line-height:1.5; text-align:justify; }
.coc-doc h2 { font:700 10.5pt Arial,sans-serif; color:var(--red); letter-spacing:1px;
  border-bottom:1.5px solid var(--red); padding-bottom:3px; margin:5mm 0 2mm; }
.coc-doc .scope-page h2 { margin-top:0; }
.coc-doc table.scope { width:100%; border-collapse:collapse; table-layout:fixed; }
.coc-doc table.scope th, .coc-doc table.scope td { border:1px solid var(--line); padding:6px 8px; vertical-align:middle; }
.coc-doc table.scope th { background:var(--label); font-size:10pt; color:#404040; text-align:center; }
.coc-doc table.scope td.desc, .coc-doc table.scope td.rem { text-align:left; font-size:10.5pt; }
.coc-doc table.scope td.pic { text-align:center; padding:6px; }
.coc-doc .pic-box { border:1.5px dashed #B5B5B5; background:#FAFAFA; height:44mm;
  display:flex; align-items:center; justify-content:center; color:var(--grey); font:8.5pt Arial,sans-serif; }
.coc-doc .pic-img { display:block; width:100%; height:44mm; object-fit:cover;
  border:1.5px solid var(--line); background:#FAFAFA; }
.coc-doc .annex-img { display:block; width:100%; height:100%; object-fit:cover; }
.coc-doc .sigs { display:grid; grid-template-columns:1fr 1fr; gap:30mm; margin-top:8mm; }
.coc-doc .sigs .lbl { font-weight:700; color:var(--grey); margin-bottom:9mm; }
.coc-doc .sigs .line { border-top:1.3px solid #404040; padding-top:4px; }
.coc-doc .sigs small { display:block; color:var(--grey); font-style:italic; font-size:9pt; }
.coc-doc h3 { font:700 13pt Arial,sans-serif; margin:0 0 3px; }
.coc-doc .annex-sub { font-size:9.5pt; color:var(--grey); border-bottom:1.5px solid var(--red); padding-bottom:4px; margin-bottom:3mm; }
.coc-doc .grid { display:grid; grid-template-columns:repeat(4,1fr); gap:4mm 4mm; align-items:end; }
.coc-doc .grid.g8 { grid-template-columns:repeat(8,1fr); gap:3mm; }
.coc-doc .slot { border:1.5px dashed #B5B5B5; background:#FAFAFA; display:flex; align-items:flex-end;
  justify-content:center; color:var(--grey); font:8.5pt Arial,sans-serif; padding-bottom:4px; }
.coc-doc .slot.p { aspect-ratio:3/4; } .coc-doc .slot.l { aspect-ratio:4/3; }
.coc-doc h4.sub { font:700 10pt Arial,sans-serif; color:var(--red); letter-spacing:1px; margin:0 0 3mm;
  padding-bottom:2px; border-bottom:1px solid var(--line); }
.coc-doc h4.sub:not(:first-of-type) { margin-top:4mm; }
.coc-doc .annex-sigs { margin-top:6mm; }
.coc-doc footer { margin-top:auto; border-top:1px solid var(--line); padding-top:6px;
  display:flex; justify-content:space-between; font:7.5pt Arial,sans-serif; color:var(--grey); }
@media print {
  .coc-no-print { display:none !important; }
  .coc-doc { background:#fff; }
  .coc-doc .page { margin:0; box-shadow:none; width:auto; min-height:0; height:209mm;
    overflow:hidden; page-break-after:always; break-after:page; }
  .coc-doc .page:last-child { page-break-after:auto; break-after:auto; }
  @page { size:A4 landscape; margin:0; }
}
`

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

function ScopeTable({ rows }: { rows: NonNullable<Coc['scope_rows']> }) {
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
        <col style={{ width: '20%' }} />
        <col style={{ width: '29%' }} />
        <col style={{ width: '29%' }} />
        <col style={{ width: '22%' }} />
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
            <td className="desc">—</td>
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

export function CocDocument({ coc }: { coc: Coc }) {
  const clientName = coc.client_name_snapshot ?? coc.client_name ?? '—'
  const clientAddress = coc.client_address_snapshot ?? coc.client_address ?? ''
  const preparedName = coc.prepared_by_name || '—'
  const preparedPosition = coc.prepared_by_position || ''
  const annex = coc.annex_photos ?? []
  const facilityPhotos = annex.filter((p) => p.section === 'facility')
  const installationPhotos = annex.filter((p) => p.section !== 'facility')

  return (
    <div className="coc-doc">
      <style>{CERTIFICATE_CSS}</style>

      {/* PAGE 1 */}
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
                <br />
                <span>{clientAddress}</span>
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
          This is to certify that as of{' '}
          <strong>{fmtDate(coc.completion_date)}</strong>,{' '}
          <strong>METAL-PRO INDUSTRIAL PRODUCTS AND SERVICES</strong> has completed the Project{' '}
          <strong>&ldquo;{fmt(coc.subject)}&rdquo;</strong>.
          {coc.certification_text ? ` ${coc.certification_text}` : ''}
        </p>

        <h2>SCOPE OF WORK</h2>
        <ScopeTable rows={coc.scope_rows ?? []} />

        <footer>
          <span>METAL-PRO INDUSTRIAL PRODUCTS AND SERVICES</span>
          <span>
            {coc.coc_no} &nbsp;|&nbsp; Page 1 of 3
          </span>
        </footer>
      </section>

      {/* PAGE 2: SCOPE OF WORK */}
      <section className="page scope-page">
        <div className="mini-head">
          <img src={logo} alt="Metal-Pro" />
        </div>
        <h2>SCOPE OF WORK</h2>
        <ScopeTable rows={coc.scope_rows ?? []} />

        <div className="sigs">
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
              <strong>{coc.verified_by_name || 'Pending verification'}</strong>
              <br />
              <span>{coc.verified_by_position || ''}</span>
              <small>Signature over printed name / Date</small>
            </div>
          </div>
        </div>

        <footer>
          <span>METAL-PRO INDUSTRIAL PRODUCTS AND SERVICES</span>
          <span>
            {coc.coc_no} &nbsp;|&nbsp; Page 2 of 3
          </span>
        </footer>
      </section>

      {/* PAGE 3: ANNEX */}
      <section className="page">
        <div className="mini-head">
          <img src={logo} alt="Metal-Pro" />
        </div>
        <h3>ANNEX A &ndash; PHOTO DOCUMENTATION</h3>
        <div className="annex-sub">
          {fmt(coc.subject)} &nbsp;|&nbsp; {coc.coc_no}
        </div>

        <h4 className="sub">FACILITY / AREA PHOTOS</h4>
        <div className="grid">
          {facilityPhotos.length > 0 ? (
            facilityPhotos.map((p) => (
              <div key={p.id} className="slot l p-0 overflow-hidden">
                <MediaThumb
                  mediaId={p.media_id}
                  alt="Facility photo"
                  className="annex-img"
                  fallback={<span>Photo</span>}
                />
              </div>
            ))
          ) : (
            [1, 2, 3, 4].map((n) => (
              <div key={n} className="slot l">
                <span>Facility / Area Photo {n}</span>
              </div>
            ))
          )}
        </div>

        <h4 className="sub">INSTALLATION PHOTOS</h4>
        <div className="grid g8">
          {installationPhotos.length > 0 ? (
            installationPhotos.map((p) => (
              <div key={p.id} className="slot p p-0 overflow-hidden">
                <MediaThumb
                  mediaId={p.media_id}
                  alt="Installation photo"
                  className="annex-img"
                  fallback={<span>Photo</span>}
                />
              </div>
            ))
          ) : (
            [1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <div key={n} className="slot p">
                <span>Photo {n}</span>
              </div>
            ))
          )}
        </div>

        <div className="sigs annex-sigs">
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
              <strong>{coc.verified_by_name || 'Pending verification'}</strong>
              <br />
              <span>{coc.verified_by_position || ''}</span>
              <small>Signature over printed name / Date</small>
            </div>
          </div>
        </div>

        <footer>
          <span>METAL-PRO INDUSTRIAL PRODUCTS AND SERVICES</span>
          <span>
            {coc.coc_no} &nbsp;|&nbsp; Page 3 of 3
          </span>
        </footer>
      </section>
    </div>
  )
}
