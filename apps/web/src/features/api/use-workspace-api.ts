import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { HomeworkDto, PlatformCode } from '@deadline/contracts'
import { useAuth } from './auth-context'
import {
  ApiError,
  apiEnabled,
  addConnection,
  checkConnection,
  listConnections,
  listHomeworks,
  listSyncJobs,
  removeConnection,
  triggerSync,
  updateConnection,
  type ConnectionDto,
  type SyncJobDto,
} from './client'

export interface WorkspaceApiValue {
  enabled: boolean
  connections: ConnectionDto[]
  jobs: SyncJobDto[]
  /** Homework synced from the user's platforms. */
  homeworks: HomeworkDto[]
  /** Set when the synced homework could not be loaded; kept apart so connections still show. */
  homeworkError: string
  error: string
  busy: boolean
  refresh: () => Promise<void>
  connect: (platform: PlatformCode, credential: string) => Promise<boolean>
  /** Replaces a connection's credential, then checks the session again. */
  reauth: (id: string, credential: string) => Promise<boolean>
  disconnect: (id: string) => Promise<boolean>
  check: (id: string) => Promise<boolean>
  /** Resolves to this run's jobs (one per connection), or null when the request failed. */
  sync: () => Promise<SyncJobDto[] | null>
}

function useWorkspaceApiState(): WorkspaceApiValue {
  const { user } = useAuth()
  const enabled = apiEnabled() && Boolean(user)
  const [connections, setConnections] = useState<ConnectionDto[]>([])
  const [jobs, setJobs] = useState<SyncJobDto[]>([])
  const [homeworks, setHomeworks] = useState<HomeworkDto[]>([])
  const [homeworkError, setHomeworkError] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    if (!enabled) { setHomeworks([]); return }
    const homeworkLoad = listHomeworks().then(
      result => { setHomeworks(result.homeworks ?? []); setHomeworkError('') },
      cause => setHomeworkError(messageOf(cause)),
    )
    try {
      const [connectionResult, jobResult] = await Promise.all([listConnections(), listSyncJobs()])
      setConnections(connectionResult.connections)
      setJobs(jobResult.jobs)
      setError('')
    } catch (cause) {
      setError(messageOf(cause))
    }
    await homeworkLoad
  }, [enabled])

  useEffect(() => { void refresh() }, [refresh])

  async function run(action: () => Promise<void>): Promise<boolean> {
    setBusy(true)
    setError('')
    try {
      await action()
      return true
    } catch (cause) {
      setError(messageOf(cause))
      return false
    } finally {
      setBusy(false)
    }
  }

  const connect = useCallback((platform: PlatformCode, credential: string) => run(async () => {
    const { connection } = await addConnection(platform, credential)
    // The connection is saved either way; a failed check just leaves its state unknown.
    await checkConnection(connection.id).catch(() => undefined)
    await refresh()
  }), [refresh])

  const reauth = useCallback((id: string, credential: string) => run(async () => {
    await updateConnection(id, credential)
    await checkConnection(id).catch(() => undefined)
    await refresh()
  }), [refresh])

  const disconnect = useCallback((id: string) => run(async () => {
    await removeConnection(id)
    await refresh()
  }), [refresh])

  const check = useCallback((id: string) => run(async () => {
    const result = await checkConnection(id)
    setConnections(current => current.map(item => item.id === id ? { ...item, sessionStatus: result.sessionStatus } : item))
  }), [])

  const sync = useCallback(async () => {
    const box: { jobs: SyncJobDto[] | null } = { jobs: null }
    const ok = await run(async () => {
      box.jobs = (await triggerSync()).jobs
      await refresh()
    })
    return ok ? box.jobs : null
  }, [refresh])

  return useMemo(
    () => ({ enabled, connections, jobs, homeworks, homeworkError, error, busy, refresh, connect, reauth, disconnect, check, sync }),
    [enabled, connections, jobs, homeworks, homeworkError, error, busy, refresh, connect, reauth, disconnect, check, sync],
  )
}

const WorkspaceApiContext = createContext<WorkspaceApiValue | null>(null)

export function WorkspaceApiProvider({ children }: { children: ReactNode }) {
  const value = useWorkspaceApiState()
  return createElement(WorkspaceApiContext.Provider, { value }, children)
}

export function useWorkspaceApi(): WorkspaceApiValue {
  const value = useContext(WorkspaceApiContext)
  if (!value) throw new Error('useWorkspaceApi must be used within WorkspaceApiProvider')
  return value
}

function messageOf(cause: unknown): string {
  if (cause instanceof ApiError) return cause.message
  return cause instanceof Error ? cause.message : '请求失败，请稍后重试。'
}
