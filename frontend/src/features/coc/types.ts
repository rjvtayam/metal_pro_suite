/**
 * API types are re-exported from the orval-generated OpenAPI models
 * (`npm run codegen`) — no hand-written mirrors to drift.
 * Form values and helpers below stay local to the feature.
 */
import type {
  CocAnnexPhotoOut,
  CocListOut,
  CocOrientation,
  CocOut,
  CocScopeRowOut,
} from '../../shared/api/generated/model'
import type { AnnexDraft } from './photo-upload'

export type CocScopeRow = CocScopeRowOut
export type CocAnnexPhoto = CocAnnexPhotoOut
export type Coc = CocOut
export type CocListItem = CocListOut
export type { CocOrientation }

/** Form values (create/edit). */
export interface CocFormValues {
  project_id: string
  subject: string
  po_number: string
  issue_date: string
  completion_date: string
  certification_text: string
  scope_rows: {
    line_no: number
    description: string
    remarks: string
    before_photo_id: string | null
    after_photo_id: string | null
  }[]
  annex_photos: AnnexDraft[]
}

export function defaultCertificationText(subject: string, completionDate: string): string {
  const date = completionDate
    ? new Date(`${completionDate}T00:00:00`).toLocaleDateString('en-PH', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : '[Completion Date]'
  const subj = subject.trim() || '[Project / Subject]'
  return `This is to certify that as of ${date}, METAL-PRO INDUSTRIAL PRODUCTS AND SERVICES has completed the Project "${subj}".`
}

export function emptyCocForm(projectId = ''): CocFormValues {
  return {
    project_id: projectId,
    subject: '',
    po_number: '',
    issue_date: '',
    completion_date: '',
    certification_text: '',
    scope_rows: [
      { line_no: 1, description: '', remarks: '', before_photo_id: null, after_photo_id: null },
    ],
    annex_photos: [],
  }
}
