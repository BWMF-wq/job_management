import type { HomeworkStatus } from '@deadline/contracts'
import type { CourseRef } from '../../common/homework.model'
import { EDUCODER_ENDPOINTS } from './endpoints'

type Json = Record<string, unknown>

export function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const text = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : ''

/** Browser cookie string or JSON {"cookie": "..."}; anything without a name=value pair is rejected. */
export function parseEducoderCredential(input: string | null | undefined): { cookie: string } | null {
  const raw = input?.trim()
  if (!raw) return null
  let cookie = raw
  if (raw.startsWith('{')) {
    const json = safeJson(raw)
    if (!isRecord(json) || typeof json.cookie !== 'string') return null
    cookie = json.cookie
  }
  const pairs = cookie.split(';').map(part => part.trim()).filter(part => /^[^=\s:]+=\S/.test(part))
  return pairs.length ? { cookie: pairs.join('; ') } : null
}

/** The signed-in login name, or null for guests and error payloads. */
export function parseUserLogin(body: string): string | null {
  const json = safeJson(body)
  if (!isRecord(json)) return null
  const user = isRecord(json.user) ? json.user : json
  const login = text(user.login)
  return login ? login : null
}

export interface EducoderCoursePage {
  courses: CourseRef[]
  total: number
}

export function parseCourses(body: string): EducoderCoursePage | null {
  const json = safeJson(body)
  if (!isRecord(json) || !Array.isArray(json.courses)) return null
  const courses: CourseRef[] = []
  for (const item of json.courses) {
    if (!isRecord(item)) continue
    const id = text(item.id ?? item.course_id)
    const name = text(item.name ?? item.course_name)
    if (!/^\d+$/.test(id) || !name) continue
    courses.push({ externalId: id, name, sourceUrl: `${EDUCODER_ENDPOINTS.web}/classrooms/${id}` })
  }
  const total = Number(json.count ?? json.courses_count ?? courses.length)
  return { courses, total: Number.isFinite(total) ? total : courses.length }
}

/** "YYYY-MM-DD HH:mm[:ss]" is Beijing time; strings with an offset or Z are taken as-is. */
export function parseBeijingTime(value: unknown): Date | null {
  const raw = text(value)
  if (!raw) return null
  if (/(Z|[+-]\d{2}:?\d{2})$/.test(raw)) {
    const date = new Date(raw)
    return Number.isNaN(date.getTime()) ? null : date
  }
  const m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(raw)
  if (!m) return null
  const [, y, mo, d, h, mi, s] = m.map(Number)
  return new Date(Date.UTC(y, mo - 1, d, h - 8, mi, Number.isNaN(s) ? 0 : s))
}

export function mapEducoderStatus(item: Json): HomeworkStatus {
  const score = text(item.work_score ?? item.score)
  if (score && score !== '--' && score !== '未评分') return 'graded'
  const label = text(item.commit_status ?? item.work_status ?? item.status_text)
  if (/已评|已批/.test(label)) return 'graded'
  if (/已提交|已完成|延时提交|补交/.test(label)) return 'submitted'
  if (/未提交|未开启|未完成|待提交/.test(label)) return 'pending'
  // Practice (shixun) homework has no status label; progress lives in the challenge counters.
  if (text(item.student_passed_time)) return 'submitted'
  const total = Number(item.challenge_count)
  const finished = Number(item.finished_challenge_count)
  if (Number.isFinite(total) && total > 0 && Number.isFinite(finished)) {
    return finished >= total ? 'submitted' : 'pending'
  }
  return 'unknown'
}

export interface EducoderWork {
  id: string
  title: string
  deadline: Date | null
  start: Date | null
  status: HomeworkStatus
  statusText: string
  score?: string
}

export function parseHomeworks(body: string): { items: EducoderWork[]; total: number } | null {
  const json = safeJson(body)
  if (!isRecord(json) || !Array.isArray(json.homeworks)) return null
  const items: EducoderWork[] = []
  for (const item of asArray(json.homeworks)) {
    if (!isRecord(item)) continue
    const id = text(item.homework_id ?? item.id)
    const title = text(item.name ?? item.homework_name)
    if (!id || !title) continue
    const status = mapEducoderStatus(item)
    const score = text(item.work_score ?? item.score)
    items.push({
      id,
      title,
      deadline: parseBeijingTime(item.end_time ?? item.deadline),
      start: parseBeijingTime(item.publish_time ?? item.start_time),
      status,
      statusText: text(item.commit_status ?? item.work_status ?? item.status_text),
      ...(status === 'graded' && score ? { score } : {}),
    })
  }
  const total = Number(json.all_count ?? json.task_count ?? json.count ?? items.length)
  return { items, total: Number.isFinite(total) ? total : items.length }
}
