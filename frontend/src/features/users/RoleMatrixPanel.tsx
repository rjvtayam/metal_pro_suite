import type { UserOut, UserRole } from '../../shared/api/generated/model'
import { Chip, PanelHead } from '../../shared/ui/Panel'
import {
  PERMISSION_MODULES,
  ROLES,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  userAccountState,
  type AccessLevel,
} from './role-catalog'

const ICON_SHIELD = (
  <>
    <path d="M12 3 5 6v5.5c0 4.2 2.9 7.9 7 9.5 4.1-1.6 7-5.3 7-9.5V6l-7-3Z" />
    <path d="m9 12 2 2 4-4" />
  </>
)

const LEVEL_BADGE: Record<AccessLevel, string> = {
  Full: 'bg-[#141519] text-white border-[#141519]',
  Approve: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Issue: 'bg-blue-50 text-blue-700 border-blue-200',
  Edit: 'bg-amber-50 text-amber-800 border-amber-200',
  View: 'bg-slate-100 text-slate-700 border-slate-200',
  None: 'bg-transparent text-steel/45 border-transparent',
}

export function RoleMatrixPanel({
  users,
  selectedRole,
  onSelectRole,
}: {
  users: UserOut[]
  selectedRole: '' | UserRole
  onSelectRole: (role: '' | UserRole) => void
}) {
  const activeCounts = new Map<UserRole, number>()
  for (const r of ROLES) activeCounts.set(r, 0)
  for (const u of users) {
    if (userAccountState(u) === 'active' && activeCounts.has(u.role as UserRole)) {
      activeCounts.set(u.role as UserRole, (activeCounts.get(u.role as UserRole) ?? 0) + 1)
    }
  }

  return (
    <div className="tech-card anim-fade-up mt-4 rounded-2xl border border-line/60 bg-white p-5 shadow-[0_1px_3px_rgba(15,15,20,0.06)]">
      <PanelHead
        icon={ICON_SHIELD}
        title="RBAC Role & Permission Matrix"
        subtitle="Click a role card to filter the Staff Directory · Self-demotion is blocked to preserve Admin recovery"
        right={<Chip>6 Roles</Chip>}
      />

      {/* Interactive Role Summary Cards */}
      <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {ROLE_DESCRIPTIONS.map((item) => {
          const count = activeCounts.get(item.role) ?? 0
          const active = selectedRole === item.role
          return (
            <button
              key={item.role}
              type="button"
              onClick={() => onSelectRole(active ? '' : item.role)}
              aria-pressed={active}
              className={`rounded-xl border px-3.5 py-2.5 text-left transition ${
                active
                  ? 'border-brand bg-brand-light/40 shadow-xs'
                  : 'border-line/60 bg-[#fafafb] hover:border-ink/35'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
                  {item.label}
                </span>
                <span className="rounded-full border border-line/70 bg-white px-2 py-0.5 font-mono text-[10px] font-bold text-steel">
                  {count} active
                </span>
              </div>
              <p className="mt-1 text-xs text-steel">{item.scope}</p>
            </button>
          )
        })}
      </div>

      {/* Live Module × Role Matrix */}
      <div className="mt-4 overflow-x-auto rounded-xl border border-line/60">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-line/60 bg-label/70 text-[10px] font-bold uppercase tracking-wider text-steel">
              <th className="px-3 py-2 text-left">Module</th>
              {ROLES.map((r) => (
                <th key={r} className="px-2.5 py-2 text-center whitespace-nowrap">
                  {ROLE_LABELS[r]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line/45">
            {PERMISSION_MODULES.map((row) => (
              <tr key={row.module} className="hover:bg-label/30">
                <td className="px-3 py-2 font-semibold text-ink whitespace-nowrap">
                  {row.module}
                </td>
                {ROLES.map((role) => {
                  const level = row.resolve(role)
                  return (
                    <td key={role} className="px-2.5 py-2 text-center">
                      <span
                        className={`inline-block rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold ${LEVEL_BADGE[level]}`}
                      >
                        {level === 'None' ? '—' : level}
                      </span>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
