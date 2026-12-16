/**
 * Per-user workspace preferences stored in localStorage with live change sync.
 */
import { useEffect, useState } from 'react'

import type { CocOrientation } from '../api/generated/model'

export type RangeDays = 7 | 14 | 30
export type ComparisonGrain = 'week' | 'month' | 'year'

export interface WorkspacePreferences {
  defaultRangeDays: RangeDays
  defaultComparisonGrain: ComparisonGrain
  defaultCocOrientation: CocOrientation
  realtimeToasts: boolean
  compactTables: boolean
}

const DEFAULT_PREFS: WorkspacePreferences = {
  defaultRangeDays: 14,
  defaultComparisonGrain: 'month',
  defaultCocOrientation: 'portrait',
  realtimeToasts: true,
  compactTables: false,
}

const CHANGE_EVENT = 'mps-prefs-changed'

function keyForUser(userId?: string | null): string {
  return `mps.prefs.${userId || 'default'}`
}

export function getPreferences(userId?: string | null): WorkspacePreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFS
  try {
    const raw = window.localStorage.getItem(keyForUser(userId))
    if (!raw) return DEFAULT_PREFS
    const parsed = JSON.parse(raw) as Partial<WorkspacePreferences>
    const range =
      parsed.defaultRangeDays === 7 ||
      parsed.defaultRangeDays === 14 ||
      parsed.defaultRangeDays === 30
        ? parsed.defaultRangeDays
        : DEFAULT_PREFS.defaultRangeDays
    const grain =
      parsed.defaultComparisonGrain === 'week' ||
      parsed.defaultComparisonGrain === 'month' ||
      parsed.defaultComparisonGrain === 'year'
        ? parsed.defaultComparisonGrain
        : DEFAULT_PREFS.defaultComparisonGrain
    const cocOrientation: CocOrientation =
      parsed.defaultCocOrientation === 'portrait' ||
      parsed.defaultCocOrientation === 'landscape'
        ? parsed.defaultCocOrientation
        : DEFAULT_PREFS.defaultCocOrientation
    return {
      defaultRangeDays: range,
      defaultComparisonGrain: grain,
      defaultCocOrientation: cocOrientation,
      realtimeToasts:
        typeof parsed.realtimeToasts === 'boolean'
          ? parsed.realtimeToasts
          : DEFAULT_PREFS.realtimeToasts,
      compactTables:
        typeof parsed.compactTables === 'boolean'
          ? parsed.compactTables
          : DEFAULT_PREFS.compactTables,
    }
  } catch {
    return DEFAULT_PREFS
  }
}

export function savePreferences(
  userId: string | null | undefined,
  patch: Partial<WorkspacePreferences>,
): WorkspacePreferences {
  const next = { ...getPreferences(userId), ...patch }
  try {
    window.localStorage.setItem(keyForUser(userId), JSON.stringify(next))
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { userId: userId ?? null } }))
  } catch {
    /* ignore storage quota failures */
  }
  return next
}

export function resetPreferences(userId?: string | null): WorkspacePreferences {
  try {
    window.localStorage.removeItem(keyForUser(userId))
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { userId: userId ?? null } }))
  } catch {
    /* ignore */
  }
  return DEFAULT_PREFS
}

export function usePreferences(userId?: string | null) {
  const [prefs, setPrefs] = useState<WorkspacePreferences>(() => getPreferences(userId))

  useEffect(() => {
    const sync = () => setPrefs(getPreferences(userId))
    const rafId = window.requestAnimationFrame(sync)
    window.addEventListener(CHANGE_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener(CHANGE_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [userId])

  return {
    prefs,
    updatePrefs: (patch: Partial<WorkspacePreferences>) => setPrefs(savePreferences(userId, patch)),
    resetPrefs: () => setPrefs(resetPreferences(userId)),
  }
}
