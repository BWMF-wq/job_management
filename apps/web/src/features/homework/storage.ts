import { z } from 'zod'
import type { WorkspaceState } from './model'

export const STORAGE_KEY = 'deadline-desk.workspace.v1'
const workspaceSchema = z.object({
  version: z.literal(1),
  homeworks: z.array(z.object({
    id: z.string().min(1),
    title: z.string().trim().min(1).max(200),
    course: z.string().trim().min(1).max(120),
    platform: z.enum(['chaoxing', 'icourse163', 'educoder']),
    deadlineUtc: z.string().datetime({ offset: true }).nullable(),
    status: z.enum(['pending', 'submitted', 'graded', 'unknown']),
    score: z.string().optional(),
    sourceUrl: z.string().url().refine(value => /^https?:\/\//i.test(value)).optional(),
    syncedAt: z.string().datetime({ offset: true }).nullable(),
    source: z.enum(['demo', 'local']),
    locallyCompleted: z.boolean(),
    notes: z.string().max(2000),
  })),
  reminders: z.object({ h24: z.boolean(), h3: z.boolean(), h1: z.boolean() }),
  showDemo: z.boolean(),
  platformHandled: z.array(z.string().min(1)).optional(),
})

export function loadWorkspace(storage: Pick<Storage, 'getItem'>): WorkspaceState | null {
  const value = storage.getItem(STORAGE_KEY)
  return value === null ? null : workspaceSchema.parse(JSON.parse(value))
}
export function saveWorkspace(storage: Pick<Storage, 'setItem'>, state: WorkspaceState) {
  storage.setItem(STORAGE_KEY, JSON.stringify(workspaceSchema.parse(state)))
}

export const READ_ERROR = '无法读取本地记录。为保护原数据，暂不保存修改；请检查浏览器存储权限或备份原记录。'
const SAVE_ERROR = '保存失败，修改未生效。请检查浏览器存储权限和可用空间。'

export function emptyWorkspace(): WorkspaceState {
  return { version: 1, homeworks: [], reminders: { h24: true, h3: true, h1: true }, showDemo: true }
}
export function readCurrentWorkspace() {
  try { return loadWorkspace(localStorage) }
  catch { throw new Error(READ_ERROR) }
}
function persist(state: WorkspaceState) {
  try { saveWorkspace(localStorage, state) }
  catch { throw new Error(SAVE_ERROR) }
  return state
}
async function withWorkspaceLock<T>(operation: () => T): Promise<T> {
  if (!navigator.locks?.request) {
    throw new Error('无法安全保存：浏览器不支持 Web Locks。请使用最新版 Edge 或 Chrome，通过 HTTPS 或 localhost 打开工作台；原数据未修改。')
  }
  return navigator.locks.request(STORAGE_KEY, async () => operation())
}

export function initializeWorkspace(seed?: WorkspaceState) {
  return withWorkspaceLock(() => {
    const current = readCurrentWorkspace()
    // Only a genuinely new workspace may seed, never a stale snapshot after a clear.
    return current ?? (seed ? persist(seed) : emptyWorkspace())
  })
}
export function mutateWorkspace(mutation: (current: WorkspaceState) => WorkspaceState) {
  return withWorkspaceLock(() => {
    // Read and validate INSIDE the origin-wide lock, including every preference change.
    const current = readCurrentWorkspace() ?? emptyWorkspace()
    return persist(mutation(current))
  })
}
