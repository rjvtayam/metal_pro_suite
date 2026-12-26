import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  useAddClientContactApiV1ClientsClientIdContactsPost,
  useDeleteClientApiV1ClientsClientIdDelete,
  useGetClientApiV1ClientsClientIdGet,
  useListProjectsApiV1ProjectsGet,
  useUpdateClientApiV1ClientsClientIdPatch,
} from '../../shared/api/generated/endpoints'
import type {
  ClientContactCreate,
  ClientDetailOut,
  ClientUpdate,
  ProjectOut,
} from '../../shared/api/generated/model'
import { ApiError } from '../../shared/lib/api'
import { formatCurrency, formatDate } from '../../shared/lib/formatters'
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog'
import { Chip, Icon } from '../../shared/ui/Panel'
import { Badge, StatusBadge } from '../../shared/ui/StatusBadge'
import { Button, Field, inputClass } from '../../shared/ui/form-controls'

const ICON_BUILDING = (
  <>
    <path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M9 7h2M9 11h2M9 15h2M16 11h2a2 2 0 0 1 2 2v8H4" />
  </>
)
const ICON_USERS = (
  <>
    <circle cx="9" cy="8" r="3" />
    <path d="M3 20a6 6 0 0 1 12 0M16 11a2.5 2.5 0 1 0 0-5M17.5 20a5 5 0 0 0-1.8-3.8" />
  </>
)
const ICON_BRIEFCASE = (
  <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M4 7h16a1 1 0 0 1 1 1v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a1 1 0 0 1 1-1Z" />
)

function formatAddress(c: ClientDetailOut): string {
  return [c.address_line1, c.address_line2, c.city, c.region, c.postal_code]
    .filter(Boolean)
    .join(', ')
}

export function ClientDrawer({
  clientId,
  onClose,
  canWriteClient,
  canCreateProject,
}: {
  clientId: string | null
  onClose: () => void
  canWriteClient: boolean
  canCreateProject: boolean
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [addingContact, setAddingContact] = useState(false)
  const [confirmingBin, setConfirmingBin] = useState(false)

  useEffect(() => {
    if (!clientId) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [clientId, onClose])

  const { data: detailRes, isLoading } = useGetClientApiV1ClientsClientIdGet(clientId ?? '', {
    query: {
      queryKey: ['clients', 'detail', clientId],
      enabled: Boolean(clientId),
    },
  })
  const detail: ClientDetailOut | undefined =
    detailRes?.status === 200 ? detailRes.data : undefined

  const { data: projRes, isLoading: loadingProjects } = useListProjectsApiV1ProjectsGet(
    { client_id: clientId ?? undefined, limit: 25 },
    {
      query: {
        queryKey: ['projects', 'client', clientId],
        enabled: Boolean(clientId),
      },
    },
  )
  const clientProjects: ProjectOut[] = projRes?.status === 200 ? projRes.data : []

  const updateMutation = useUpdateClientApiV1ClientsClientIdPatch({
    mutation: {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: ['clients'] })
        void queryClient.invalidateQueries({ queryKey: ['projects'] })
        setEditing(false)
      },
    },
  })

  const addContactMutation = useAddClientContactApiV1ClientsClientIdContactsPost({
    mutation: {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: ['clients'] })
        setAddingContact(false)
      },
    },
  })

  // Move to bin (soft delete) — the row leaves every list and can be restored
  // from the Bin. Blocked with a 409 while the client still has live projects.
  const binMutation = useDeleteClientApiV1ClientsClientIdDelete({
    mutation: {
      onSuccess: (r) => {
        if (r.status !== 204) return
        void queryClient.invalidateQueries({ queryKey: ['clients'] })
        void queryClient.invalidateQueries({ queryKey: ['bin'] })
        setConfirmingBin(false)
        onClose()
      },
    },
  })

  if (!clientId) return null

  const contacts = detail?.contacts ?? []

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Client details"
    >
      <div
        className="flex h-full w-full flex-col overflow-y-auto border-l border-line/70 bg-[#f6f6f8] shadow-2xl sm:max-w-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* -------------------------------------------- dark HUD drawer header */}
        <div className="relative overflow-hidden bg-[#141519] px-6 py-5 text-white">
          <div className="hero-grid absolute inset-0 opacity-60" aria-hidden />
          <div className="relative flex items-start justify-between gap-4">
            {isLoading || !detail ? (
              <div className="space-y-2">
                <div className="skeleton-dark h-4 w-28 rounded" />
                <div className="skeleton-dark h-6 w-56 rounded" />
              </div>
            ) : (
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand text-base font-black text-white shadow-md">
                  {detail.name.slice(0, 1).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[10px] font-bold text-white/85">
                      {detail.client_code}
                    </span>
                    <Badge tone={detail.is_active ? 'green' : 'grey'}>
                      {detail.is_active ? 'Active' : 'Archived'}
                    </Badge>
                  </div>
                  <h2 className="mt-1.5 truncate text-lg font-extrabold tracking-tight text-white">
                    {detail.name}
                  </h2>
                  <p className="mt-0.5 text-xs text-white/55">
                    Added {formatDate(detail.created_at)}
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close client drawer"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white/80 transition hover:bg-white/20 hover:text-white"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>

          {detail && (
            <div className="relative mt-4 grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2">
                <div className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-white/45">
                  Projects on record
                </div>
                <div className="mt-1 text-lg font-extrabold tabular-nums text-white">
                  {detail.projects_count}
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2">
                <div className="font-mono text-[9.5px] font-bold uppercase tracking-wider text-white/45">
                  Contract portfolio
                </div>
                <div className="mt-1 text-lg font-extrabold tabular-nums text-white">
                  {formatCurrency(detail.contract_total)}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ------------------------------------------------------- body cards */}
        <div className="flex-1 space-y-3 p-3.5 sm:space-y-4 sm:p-5">
          {!detail ? (
            <div className="space-y-3">
              <div className="skeleton h-32 rounded-2xl" />
              <div className="skeleton h-28 rounded-2xl" />
            </div>
          ) : (
            <>
              {/* Quick actions strip */}
              {canWriteClient && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      onClick={() => setEditing((v) => !v)}
                    >
                      {editing ? 'Cancel edit' : 'Edit client details'}
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={updateMutation.isPending}
                      onClick={() =>
                        updateMutation.mutate({
                          clientId: detail.id,
                          data: { is_active: !detail.is_active },
                        })
                      }
                    >
                      {detail.is_active ? 'Archive client' : 'Restore client'}
                    </Button>
                    <Button
                      variant="danger"
                      onClick={() => setConfirmingBin(true)}
                      title="Archive hides the client from active work; the bin removes it from every list — still restorable"
                    >
                      Move to bin
                    </Button>
                  </div>
                  {canCreateProject && (
                    <Button
                      onClick={() => navigate(`/projects?new=1&client_id=${detail.id}`)}
                    >
                      + New project
                    </Button>
                  )}
                </div>
              )}

              {/* Master Details / Edit form */}
              <div className="tech-card rounded-2xl border border-line/60 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-ink">
                    <Icon d={ICON_BUILDING} className="h-4 w-4 text-steel" />
                    Company profile &amp; billing address
                  </span>
                  {detail.tin && <Chip>TIN {detail.tin}</Chip>}
                </div>

                {editing ? (
                  <EditClientForm
                    key={detail.id}
                    detail={detail}
                    submitting={updateMutation.isPending}
                    error={updateMutation.error instanceof ApiError ? updateMutation.error.message : null}
                    onSubmit={(payload) =>
                      updateMutation.mutate({ clientId: detail.id, data: payload })
                    }
                    onCancel={() => setEditing(false)}
                  />
                ) : (
                  <dl className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <dt className="text-[10px] font-bold uppercase tracking-wider text-steel">
                        Address
                      </dt>
                      <dd className="mt-0.5 text-ink">
                        {formatAddress(detail) || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-bold uppercase tracking-wider text-steel">
                        Phone
                      </dt>
                      <dd className="mt-0.5 text-ink">{detail.phone ?? '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-bold uppercase tracking-wider text-steel">
                        Email
                      </dt>
                      <dd className="mt-0.5">
                        {detail.email ? (
                          <a className="text-brand hover:underline" href={`mailto:${detail.email}`}>
                            {detail.email}
                          </a>
                        ) : (
                          '—'
                        )}
                      </dd>
                    </div>
                  </dl>
                )}
              </div>

              {/* Contacts card */}
              <div className="tech-card rounded-2xl border border-line/60 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-ink">
                    <Icon d={ICON_USERS} className="h-4 w-4 text-steel" />
                    Contacts ({contacts.length})
                  </span>
                  {canWriteClient && (
                    <button
                      type="button"
                      onClick={() => setAddingContact((v) => !v)}
                      className="inline-flex min-h-[24px] items-center text-xs font-semibold text-brand hover:underline"
                    >
                      {addingContact ? 'Cancel' : '+ Add contact'}
                    </button>
                  )}
                </div>

                {addingContact && canWriteClient && (
                  <AddContactForm
                    submitting={addContactMutation.isPending}
                    error={
                      addContactMutation.error instanceof ApiError
                        ? addContactMutation.error.message
                        : null
                    }
                    onSubmit={(payload) =>
                      addContactMutation.mutate({ clientId: detail.id, data: payload })
                    }
                  />
                )}

                {contacts.length === 0 ? (
                  <p className="mt-3 text-xs text-steel">No point contacts saved yet.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-line/40">
                    {contacts.map((contact) => (
                      <li key={contact.id} className="py-2.5 first:pt-0 last:pb-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-ink">{contact.name}</span>
                          {contact.is_primary && <Badge tone="blue">Primary</Badge>}
                        </div>
                        <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-steel">
                          {contact.position && <span>{contact.position}</span>}
                          {contact.phone && <span>{contact.phone}</span>}
                          {contact.email && (
                            <a className="text-brand hover:underline" href={`mailto:${contact.email}`}>
                              {contact.email}
                            </a>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Linked Projects card */}
              <div className="tech-card rounded-2xl border border-line/60 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-ink">
                    <Icon d={ICON_BRIEFCASE} className="h-4 w-4 text-steel" />
                    Linked projects ({detail.projects_count})
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate(`/projects?client_id=${detail.id}`)}
                    className="inline-flex min-h-[24px] items-center text-xs font-semibold text-brand hover:underline"
                  >
                    Filter in Projects →
                  </button>
                </div>

                {loadingProjects ? (
                  <div className="mt-3 space-y-2">
                    <div className="skeleton h-10 rounded-lg" />
                    <div className="skeleton h-10 rounded-lg" />
                  </div>
                ) : clientProjects.length === 0 ? (
                  <p className="mt-3 text-xs text-steel">No projects opened for this client yet.</p>
                ) : (
                  <ul className="mt-3 space-y-2">
                    {clientProjects.map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => navigate(`/projects/${p.id}`)}
                          className="flex w-full items-center justify-between gap-3 rounded-xl border border-line/60 bg-label/30 px-3 py-2 text-left transition hover:border-brand/50 hover:bg-brand-light/30"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[11px] font-bold text-brand">
                                {p.project_code}
                              </span>
                              <StatusBadge status={p.status} />
                            </div>
                            <p className="mt-0.5 truncate text-xs font-medium text-ink">
                              {p.subject}
                            </p>
                          </div>
                          <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-ink">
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
        </div>

        {/* Move to bin — soft delete; restorable from the Bin */}
        <ConfirmDialog
          open={confirmingBin}
          title={`Move ${detail?.name ?? 'this client'} to the bin?`}
          message={
            <>
              <span className="font-mono font-semibold text-ink">{detail?.client_code}</span>{' '}
              leaves every list but nothing is destroyed — it stays in the Bin with its
              audit record and can be restored at any time. Clients with live projects are
              locked (the server answers 409).
              <br />
              <br />
              <span className="font-semibold text-ink">Archive</span> only hides the client
              from active work while keeping it listed; the{' '}
              <span className="font-semibold text-ink">bin</span> removes it from view
              entirely.
            </>
          }
          confirmLabel="Move to bin"
          busy={binMutation.isPending}
          error={binMutation.error instanceof ApiError ? binMutation.error.message : null}
          onConfirm={() => {
            if (detail) binMutation.mutate({ clientId: detail.id })
          }}
          onCancel={() => {
            setConfirmingBin(false)
            binMutation.reset()
          }}
        />
      </div>
    </div>
  )
}

function EditClientForm({
  detail,
  submitting,
  error,
  onSubmit,
  onCancel,
}: {
  detail: ClientDetailOut
  submitting: boolean
  error: string | null
  onSubmit: (payload: ClientUpdate) => void
  onCancel: () => void
}) {
  const [form, setForm] = useState({
    name: detail.name,
    address_line1: detail.address_line1 ?? '',
    address_line2: detail.address_line2 ?? '',
    city: detail.city ?? '',
    region: detail.region ?? '',
    postal_code: detail.postal_code ?? '',
    tin: detail.tin ?? '',
    phone: detail.phone ?? '',
    email: detail.email ?? '',
  })

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [k]: e.target.value }))

  return (
    <form
      className="mt-3 space-y-3"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit({
          name: form.name.trim(),
          address_line1: form.address_line1.trim() || null,
          address_line2: form.address_line2.trim() || null,
          city: form.city.trim() || null,
          region: form.region.trim() || null,
          postal_code: form.postal_code.trim() || null,
          tin: form.tin.trim() || null,
          phone: form.phone.trim() || null,
          email: form.email.trim() || null,
        })
      }}
    >
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Company name" required>
            <input className={inputClass} value={form.name} onChange={set('name')} required minLength={2} />
          </Field>
        </div>
        <Field label="Address line 1">
          <input className={inputClass} value={form.address_line1} onChange={set('address_line1')} />
        </Field>
        <Field label="Address line 2">
          <input className={inputClass} value={form.address_line2} onChange={set('address_line2')} />
        </Field>
        <Field label="City">
          <input className={inputClass} value={form.city} onChange={set('city')} />
        </Field>
        <Field label="Region / Province">
          <input className={inputClass} value={form.region} onChange={set('region')} />
        </Field>
        <Field label="Postal code">
          <input className={inputClass} value={form.postal_code} onChange={set('postal_code')} />
        </Field>
        <Field label="BIR TIN">
          <input className={inputClass} value={form.tin} onChange={set('tin')} />
        </Field>
        <Field label="Phone">
          <input className={inputClass} value={form.phone} onChange={set('phone')} />
        </Field>
        <Field label="Email">
          <input className={inputClass} type="email" value={form.email} onChange={set('email')} />
        </Field>
      </div>
      {error && <p className="text-xs font-medium text-brand">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={submitting}>
          {submitting ? 'Saving…' : 'Save changes'}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

function AddContactForm({
  submitting,
  error,
  onSubmit,
}: {
  submitting: boolean
  error: string | null
  onSubmit: (payload: ClientContactCreate) => void
}) {
  const [form, setForm] = useState({
    name: '',
    position: '',
    phone: '',
    email: '',
    is_primary: false,
  })
  const set = (k: 'name' | 'position' | 'phone' | 'email') =>
    (e: React.ChangeEvent<HTMLInputElement>) => setForm((p) => ({ ...p, [k]: e.target.value }))

  return (
    <form
      className="mt-3 rounded-xl border border-line/70 bg-label/30 p-3"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit({
          name: form.name.trim(),
          position: form.position.trim() || null,
          phone: form.phone.trim() || null,
          email: form.email.trim() || null,
          is_primary: form.is_primary,
        })
      }}
    >
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Field label="Full name" required>
          <input className={inputClass} value={form.name} onChange={set('name')} required minLength={2} />
        </Field>
        <Field label="Position">
          <input className={inputClass} value={form.position} onChange={set('position')} />
        </Field>
        <Field label="Phone">
          <input className={inputClass} value={form.phone} onChange={set('phone')} />
        </Field>
        <Field label="Email">
          <input className={inputClass} type="email" value={form.email} onChange={set('email')} />
        </Field>
      </div>
      <label className="mt-2.5 flex items-center gap-2 text-xs text-ink">
        <input
          type="checkbox"
          checked={form.is_primary}
          onChange={(e) => setForm((p) => ({ ...p, is_primary: e.target.checked }))}
        />
        Primary contact
      </label>
      {error && <p className="mt-2 text-xs font-medium text-brand">{error}</p>}
      <div className="mt-3">
        <Button type="submit" disabled={submitting}>
          {submitting ? 'Adding…' : 'Save contact'}
        </Button>
      </div>
    </form>
  )
}
