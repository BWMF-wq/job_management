import { useEffect, useRef, useState } from 'react'
import { createInitialWorkspace } from '../../data/homeworks'
import type { Homework, ReminderPreferences, WorkspaceState } from './model'
import { emptyWorkspace, initializeWorkspace, mutateWorkspace, readCurrentWorkspace, READ_ERROR, STORAGE_KEY } from './storage'

export function useWorkspace() {
  const [initial] = useState(() => {
    try {
      const stored = readCurrentWorkspace()
      return { state: stored ?? createInitialWorkspace(), seed: stored === null, error: '' }
    } catch {
      return { state: emptyWorkspace(), seed: false, error: READ_ERROR }
    }
  })
  const [state, setState] = useState(initial.state)
  const [error, setError] = useState(initial.error)
  const initialization = useRef<Promise<WorkspaceState> | null>(null)
  useEffect(() => {
    let mounted = true
    // Retain one initialization across StrictMode effect replays.
    initialization.current ??= initializeWorkspace(initial.seed ? initial.state : undefined)
    initialization.current.then(next => {
      if (mounted) { setState(next); setError('') }
    }, cause => { if (mounted) setError(cause.message) })

    function reconcile(event: StorageEvent) {
      if ((event.key !== STORAGE_KEY && event.key !== null) || (event.storageArea && event.storageArea !== localStorage)) return
      try {
        // Events may queue up; their newValue is not necessarily the latest value.
        setState(readCurrentWorkspace() ?? emptyWorkspace())
        setError('')
      } catch { setError(READ_ERROR) }
    }
    window.addEventListener('storage', reconcile)
    return () => { mounted = false; window.removeEventListener('storage', reconcile) }
  }, [initial])

  async function update(mutation: (current: WorkspaceState) => WorkspaceState): Promise<boolean> {
    try {
      const next = await mutateWorkspace(mutation)
      setState(next)
      setError('')
      return true
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败，修改未生效。请检查浏览器存储权限和可用空间。')
      return false
    }
  }
  function addHomework(item: Homework) { return update(current => ({ ...current, homeworks: [...current.homeworks, item] })) }
  function toggleHandled(id: string) {
    return update(current => ({ ...current, homeworks: current.homeworks.map(item => item.id === id ? { ...item, locallyCompleted: !item.locallyCompleted } : item) }))
  }
  function setReminder(key: keyof ReminderPreferences, value: boolean) {
    return update(current => ({ ...current, reminders: { ...current.reminders, [key]: value } }))
  }
  function setShowDemo(value: boolean) { return update(current => ({ ...current, showDemo: value })) }
  function togglePlatformHandled(id: string) {
    return update(current => {
      const marked = new Set(current.platformHandled ?? [])
      if (marked.has(id)) marked.delete(id)
      else marked.add(id)
      return { ...current, platformHandled: [...marked] }
    })
  }
  return { state, error, addHomework, toggleHandled, togglePlatformHandled, setReminder, setShowDemo }
}

export function useNow() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const interval = window.setInterval(tick, 30_000)
    window.addEventListener('focus', tick)
    return () => { window.clearInterval(interval); window.removeEventListener('focus', tick) }
  }, [])
  return now
}
