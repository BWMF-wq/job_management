import type { HomeworkDto, HomeworkStatus, PlatformCode } from '@deadline/contracts'
import type { MessageKey } from '../../i18n/messages'

export interface Homework extends HomeworkDto {
  /** demo: sample data; local: added in this browser; platform: synced from a connected platform. */
  source: 'demo' | 'local' | 'platform'
  locallyCompleted: boolean
  notes: string
}

const sourceLabels: Record<'short' | 'record' | 'detail' | 'fact', Record<Homework['source'], MessageKey>> = {
  short: { demo: '演示', local: '本地添加', platform: '平台同步' },
  record: { demo: '演示记录', local: '本地记录', platform: '平台同步' },
  detail: { demo: '演示记录 · 非平台数据', local: '本地添加', platform: '平台同步' },
  fact: { demo: '演示样例', local: '本地记录', platform: '平台同步' },
}
export function sourceLabel(source: Homework['source'], kind: keyof typeof sourceLabels): MessageKey {
  return sourceLabels[kind][source]
}

/** A synced platform record as shown in the workspace; the handled mark lives only in this browser. */
export function fromPlatform(dto: HomeworkDto, handled: ReadonlySet<string>): Homework {
  return { ...dto, source: 'platform', locallyCompleted: handled.has(dto.id), notes: '' }
}

export type Bucket = 'all' | 'active' | 'today' | 'urgent' | 'overdue' | 'unknown' | 'completed'
export interface HomeworkFilters {
  query?: string
  platform?: 'all' | PlatformCode
  status?: 'all' | HomeworkStatus
  bucket?: Bucket
  course?: string
  day?: string | null
}
export interface ReminderPreferences { h24: boolean; h3: boolean; h1: boolean }
export interface WorkspaceState {
  version: 1
  homeworks: Homework[]
  reminders: ReminderPreferences
  showDemo: boolean
  /** IDs of synced platform homework the user marked as handled in this browser. */
  platformHandled?: string[]
}
export type DeadlineState = 'critical' | 'soon' | 'normal' | 'overdue' | 'unknown'

export const platformMeta: Record<PlatformCode, { label: MessageKey; short: MessageKey; className: string }> = {
  chaoxing: { label: '学习通', short: '学', className: 'platform-chaoxing' },
  icourse163: { label: '中国大学 MOOC', short: 'M', className: 'platform-mooc' },
  educoder: { label: '头歌', short: '头', className: 'platform-educoder' },
}
export const statusLabels: Record<HomeworkStatus, MessageKey> = {
  pending: '待提交', submitted: '已提交', graded: '已批阅', unknown: '状态待确认',
}
const dayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' })

export function shanghaiDay(value: string | number): string {
  const parts = dayFormatter.formatToParts(new Date(value))
  const part = (type: string) => parts.find(p => p.type === type)!.value
  return `${part('year')}-${part('month')}-${part('day')}`
}
export function isHandled(item: Homework) {
  return item.locallyCompleted || item.status === 'submitted' || item.status === 'graded'
}
export function getDeadlineState(item: Homework, now: number): DeadlineState {
  if (!item.deadlineUtc) return 'unknown'
  const diff = Date.parse(item.deadlineUtc) - now
  if (diff <= 0) return 'overdue'
  if (diff <= 7_200_000) return 'critical'
  if (diff <= 86_400_000) return 'soon'
  return 'normal'
}
export function getSummary(items: Homework[], now: number) {
  const active = items.filter(item => !isHandled(item))
  const today = shanghaiDay(now)
  return {
    total: items.length,
    remaining: active.length,
    completed: items.length - active.length,
    today: active.filter(item => item.deadlineUtc && shanghaiDay(item.deadlineUtc) === today).length,
    critical: active.filter(item => getDeadlineState(item, now) === 'critical').length,
    urgent: active.filter(item => ['critical', 'soon'].includes(getDeadlineState(item, now))).length,
    overdue: active.filter(item => getDeadlineState(item, now) === 'overdue').length,
    unknown: active.filter(item => !item.deadlineUtc || item.status === 'unknown').length,
  }
}
export function filterHomeworks(items: Homework[], filters: HomeworkFilters, now: number): Homework[] {
  const keyword = (filters.query ?? '').trim().toLocaleLowerCase()
  return items.filter(item => {
    if (keyword && !`${item.title} ${item.course}`.toLocaleLowerCase().includes(keyword)) return false
    if (filters.platform && filters.platform !== 'all' && item.platform !== filters.platform) return false
    if (filters.status && filters.status !== 'all' && item.status !== filters.status) return false
    if (filters.course && item.course !== filters.course) return false
    if (filters.day && (!item.deadlineUtc || shanghaiDay(item.deadlineUtc) !== filters.day)) return false
    const bucket = filters.bucket ?? 'all'
    if (bucket === 'completed') return isHandled(item)
    if (bucket !== 'all' && isHandled(item)) return false
    if (bucket === 'today') return Boolean(item.deadlineUtc && shanghaiDay(item.deadlineUtc) === shanghaiDay(now))
    if (bucket === 'urgent') return ['critical', 'soon'].includes(getDeadlineState(item, now))
    if (bucket === 'overdue') return getDeadlineState(item, now) === 'overdue'
    if (bucket === 'unknown') return !item.deadlineUtc || item.status === 'unknown'
    return true
  }).sort((a, b) => Number(isHandled(a)) - Number(isHandled(b)) ||
    (a.deadlineUtc ? Date.parse(a.deadlineUtc) : Infinity) - (b.deadlineUtc ? Date.parse(b.deadlineUtc) : Infinity) || a.id.localeCompare(b.id))
}
export function groupHomeworks(items: Homework[], now: number) {
  const today = shanghaiDay(now)
  const tomorrow = shanghaiDay(now + 86_400_000)
  const groups = new Map<MessageKey, Homework[]>([
    ['需要回看', []], ['今天截止', []], ['明天截止', []], ['接下来的安排', []], ['截止时间待确认', []], ['已处理与已提交', []],
  ])
  for (const item of items) {
    const day = item.deadlineUtc ? shanghaiDay(item.deadlineUtc) : null
    const label: MessageKey = isHandled(item) ? '已处理与已提交' : !day ? '截止时间待确认' :
      getDeadlineState(item, now) === 'overdue' ? '需要回看' : day === today ? '今天截止' : day === tomorrow ? '明天截止' : '接下来的安排'
    groups.get(label)!.push(item)
  }
  return [...groups.entries()].filter(([, entries]) => entries.length)
}
export function weekDays(now: number, offset: number) {
  const day = new Date(`${shanghaiDay(now)}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7 + offset * 7)
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(day.getTime() + index * 86_400_000)
    return { key: date.toISOString().slice(0, 10), date: date.getUTCDate() }
  })
}
export function parseDeadlineInput(value: string): string | null {
  if (!value) return null
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error('请输入完整的日期与时间')
  const ms = Date.parse(`${value}:00+08:00`)
  if (!Number.isFinite(ms) || new Date(ms + 8 * 3_600_000).toISOString().slice(0, 16) !== value) throw new Error('请输入有效的截止日期')
  return new Date(ms).toISOString()
}
