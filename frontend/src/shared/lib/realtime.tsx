/**
 * Real-time Server-Sent Events (SSE) synchronization provider.
 *
 * Subscribes to `GET /api/v1/events/stream` with the Bearer token, parses SSE
 * frames over `fetch()` ReadableStream, and invalidates matching TanStack Query
 * keys across all tabs/pages whenever any user commits a mutation.
 *
 * Events emitted while the stream is down are lost (SSE has no replay), so
 * every reconnect after the first triggers a full query invalidation to catch
 * up on whatever was missed.
 */
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { tokenStore } from '../../features/auth/auth'
import { apiUrl, refreshAccessToken } from './api'
import { RealtimeContext, type RealtimeStatus } from './realtimeContext'

interface DomainEvent {
  entity?: string
  action?: string
  entity_id?: string | null
  project_id?: string | null
}

function invalidateForEvent(queryClient: QueryClient, evt: DomainEvent): void {
  void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
  void queryClient.invalidateQueries({ queryKey: ['/api/v1/dashboard/comparison'] })
  void queryClient.invalidateQueries({ queryKey: ['audit-logs'] })
  void queryClient.invalidateQueries({ queryKey: ['notifications'] })
  void queryClient.invalidateQueries({ queryKey: ['/api/v1/notifications'] })

  const { entity, action, entity_id: entityId, project_id: projectId } = evt

  // Soft delete / restore / purge reshapes the Bin listing AND its header
  // badge — refresh it for every module (docs/SOFT_DELETE_PLAN Phase 5).
  if (action === 'deleted' || action === 'restored' || action === 'purged') {
    void queryClient.invalidateQueries({ queryKey: ['bin'] })
  }

  switch (entity) {
    case 'client':
      void queryClient.invalidateQueries({ queryKey: ['clients'] })
      break
    case 'project':
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
      void queryClient.invalidateQueries({ queryKey: ['/api/v1/projects'] })
      void queryClient.invalidateQueries({ queryKey: ['ledger'] })
      if (entityId) {
        void queryClient.invalidateQueries({ queryKey: ['project', entityId] })
        void queryClient.invalidateQueries({ queryKey: [`/api/v1/projects/${entityId}`] })
      }
      break
    case 'quotation':
      void queryClient.invalidateQueries({ queryKey: ['quotations'] })
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
      if (entityId) {
        void queryClient.invalidateQueries({ queryKey: ['quotations', 'detail', entityId] })
      }
      if (projectId) {
        void queryClient.invalidateQueries({ queryKey: ['project', projectId] })
        void queryClient.invalidateQueries({ queryKey: [`/api/v1/projects/${projectId}`] })
      }
      break
    case 'bom':
      void queryClient.invalidateQueries({ queryKey: ['boms'] })
      if (entityId) void queryClient.invalidateQueries({ queryKey: ['bom', entityId] })
      if (projectId) void queryClient.invalidateQueries({ queryKey: ['project', projectId] })
      break
    case 'coc':
      void queryClient.invalidateQueries({ queryKey: ['cocs'] })
      if (entityId) void queryClient.invalidateQueries({ queryKey: ['coc', entityId] })
      if (projectId) void queryClient.invalidateQueries({ queryKey: ['project', projectId] })
      break
    case 'wac':
      void queryClient.invalidateQueries({ queryKey: ['wacs'] })
      if (entityId) void queryClient.invalidateQueries({ queryKey: ['wac', entityId] })
      if (projectId) void queryClient.invalidateQueries({ queryKey: ['project', projectId] })
      break
    case 'billing':
    case 'payment':
      void queryClient.invalidateQueries({ queryKey: ['billings'] })
      void queryClient.invalidateQueries({ queryKey: ['ledger'] })
      void queryClient.invalidateQueries({ queryKey: ['/api/v1/billings/ledger'] })
      if (entityId) {
        void queryClient.invalidateQueries({ queryKey: ['billings', 'detail', entityId] })
      }
      if (projectId) {
        void queryClient.invalidateQueries({ queryKey: ['project', projectId] })
        void queryClient.invalidateQueries({ queryKey: [`/api/v1/projects/${projectId}`] })
      }
      break
    case 'user':
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
      void queryClient.invalidateQueries({ queryKey: ['users'] })
      void queryClient.invalidateQueries({ queryKey: ['/api/v1/users'] })
      break
    default:
      break
  }
}

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<RealtimeStatus>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'connecting',
  )

  useEffect(() => {
    let cancelled = false
    let controller: AbortController | null = null
    let timer: ReturnType<typeof setTimeout> | null = null
    let attempt = 0
    let everConnected = false

    const scheduleReconnect = () => {
      if (cancelled) return
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setStatus('offline')
        return
      }
      setStatus('connecting')
      const delay = Math.min(15_000, 1000 * 2 ** Math.min(attempt, 4))
      attempt += 1
      timer = setTimeout(() => {
        void connect()
      }, delay)
    }

    const connect = async () => {
      if (cancelled) return
      let token = tokenStore.get()
      if (!token) {
        setStatus('offline')
        return
      }

      controller = new AbortController()
      setStatus((prev) => (prev === 'live' ? 'live' : 'connecting'))

      try {
        let res = await fetch(apiUrl('/api/v1/events/stream'), {
          headers: {
            Accept: 'text/event-stream',
            Authorization: `Bearer ${token}`,
          },
          signal: controller.signal,
        })

        if (res.status === 401) {
          token = await refreshAccessToken()
          if (!token || cancelled) {
            setStatus('offline')
            return
          }
          res = await fetch(apiUrl('/api/v1/events/stream'), {
            headers: {
              Accept: 'text/event-stream',
              Authorization: `Bearer ${token}`,
            },
            signal: controller.signal,
          })
        }

        if (!res.ok || !res.body) {
          scheduleReconnect()
          return
        }

        attempt = 0
        setStatus('live')
        if (everConnected) {
          // This is a reconnect: every domain_change emitted while the stream
          // was down is gone for good, so the only way to catch up is a full
          // resync of whatever is on screen.
          void queryClient.invalidateQueries()
        } else {
          everConnected = true
        }

        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        let eventName = 'message'
        let dataLines: string[] = []

        const flushFrame = () => {
          if (dataLines.length > 0) {
            const raw = dataLines.join('\n')
            if (eventName === 'domain_change') {
              try {
                const parsed = JSON.parse(raw) as DomainEvent
                invalidateForEvent(queryClient, parsed)
              } catch {
                // Ignore malformed payloads.
              }
            }
          }
          eventName = 'message'
          dataLines = []
        }

        while (!cancelled) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split(/\r?\n/)
          buffer = lines.pop() ?? ''

          for (const line of lines) {
            if (line === '') {
              flushFrame()
            } else if (line.startsWith(':')) {
              // Keepalive comment
            } else if (line.startsWith('event:')) {
              eventName = line.slice(6).trim()
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trim())
            }
          }
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return
      }

      scheduleReconnect()
    }

    const onOnline = () => {
      if (cancelled) return
      attempt = 0
      if (timer) clearTimeout(timer)
      void connect()
    }
    const onOffline = () => {
      controller?.abort()
      setStatus('offline')
    }

    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    void connect()

    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
      controller?.abort()
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  }, [queryClient])

  return <RealtimeContext.Provider value={status}>{children}</RealtimeContext.Provider>
}
