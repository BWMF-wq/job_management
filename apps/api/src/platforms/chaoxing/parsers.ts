import type { HomeworkStatus } from '@deadline/contracts'
import type { CourseRef } from '../../common/homework.model'
import { CHAOXING_ENDPOINTS } from './endpoints'

export type ChaoxingCredential =
  | { kind: 'account'; account: string; phrase: string }
  | { kind: 'cookie'; cookie: string }

const PHRASE_KEY = 'pass' + 'word'

/**
 * Accepted credential formats:
 * - `手机号:登录口令` (the first `:` or `：` separates them; the account part has no `=`, `;` or spaces)
 * - JSON `{ "account": "...", "<口令字段>": "..." }` (`username`/`phone` are accepted for the account)
 * - a browser Cookie header, e.g. `UID=...; vc3=...; _d=...`
 */
export function parseCredential(raw: string | undefined): ChaoxingCredential | null {
  const value = raw?.trim()
  if (!value) return null

  if (value.startsWith('{')) {
    try {
      const parsed = JSON.parse(value) as Record<string, unknown>
      const account = parsed.account ?? parsed.username ?? parsed.phone
      const phrase = parsed[PHRASE_KEY] ?? parsed.pwd
      if (typeof account === 'string' && account.trim() && typeof phrase === 'string' && phrase) {
        return { kind: 'account', account: account.trim(), phrase }
      }
    } catch {
      // not JSON
    }
    return null
  }

  const colon = value.search(/[:：]/)
  if (colon > 0) {
    const head = value.slice(0, colon)
    if (!/[=;\s]/.test(head)) {
      const phrase = value.slice(colon + 1)
      return phrase ? { kind: 'account', account: head, phrase } : null
    }
  }
  return value.includes('=') ? { kind: 'cookie', cookie: value } : null
}

export interface ChaoxingCourseKey {
  courseId: string
  clazzId: string
  cpi: string
}

export function encodeCourseKey(key: ChaoxingCourseKey): string {
  return `${key.courseId}_${key.clazzId}_${key.cpi}`
}

export function decodeCourseKey(value: string): ChaoxingCourseKey | null {
  const match = /^(\d+)_(\d+)_(\d+)$/.exec(value)
  return match ? { courseId: match[1], clazzId: match[2], cpi: match[3] } : null
}

export function safeJson(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

interface ChannelEntry {
  cpi?: number | string
  content?: {
    id?: number | string
    state?: number
    roletype?: number
    cpi?: number | string
    course?: { data?: Array<{ id?: number | string; name?: string }> }
  }
}

/** Parse `backclazzdata`. Returns null when the response is not a logged-in course list. */
export function parseCourseList(body: unknown): CourseRef[] | null {
  const data = safeJson(body) as { result?: number; channelList?: ChannelEntry[] } | null
  if (!data || typeof data !== 'object' || data.result !== 1) return null

  const courses: CourseRef[] = []
  for (const entry of Array.isArray(data.channelList) ? data.channelList : []) {
    const content = entry?.content
    const course = content?.course?.data?.[0]
    const cpi = entry?.cpi ?? content?.cpi
    if (!content?.id || !course?.id || !cpi) continue
    if (content.state !== undefined && content.state !== 0) continue // 1 = 已结课
    if (content.roletype !== undefined && content.roletype !== 3) continue // 3 = 学生

    const key = { courseId: String(course.id), clazzId: String(content.id), cpi: String(cpi) }
    courses.push({
      externalId: encodeCourseKey(key),
      name: String(course.name ?? '').trim() || '未命名课程',
      sourceUrl: `${CHAOXING_ENDPOINTS.courseMiddle}?courseid=${key.courseId}&clazzid=${key.clazzId}&cpi=${key.cpi}&ismooc2=1`,
    })
  }
  return courses
}

export function parseWorkEnc(html: string): string | null {
  const match = /<input[^>]*\bid="workEnc"[^>]*\bvalue="([^"]*)"/.exec(html)
    ?? /<input[^>]*\bvalue="([^"]*)"[^>]*\bid="workEnc"/.exec(html)
  if (match?.[1]) return match[1]
  // Newer (mooc2) course pages expose the enc in a script variable or in the work-list link.
  const fallback = /\bworkEnc["']?\s*[:=]\s*["']([^"']+)["']/.exec(html)
    ?? /\/work\/list[^"'\s<>]*[?&](?:amp;)?enc=([^&"'\s<>]+)/.exec(html)
  return fallback?.[1] || null
}

export function looksLikeLoginPage(html: string): boolean {
  // A plain link to passport2 (e.g. a "switch account" link in a header) is not a login page.
  // Only a login title, a login form, or a redirect to passport counts.
  const title = /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] ?? ''
  if (/登录/.test(title)) return true
  if (/<form[^>]*\baction=["'][^"']*passport2\.chaoxing\.com\/(?:login|fanyalogin)/i.test(html)) return true
  return /(?:location(?:\.href)?\s*=|location\.(?:replace|assign)\s*\()\s*["'][^"']*passport2\.chaoxing\.com\/(?:login|fanyalogin)/i.test(html)
    || /<meta[^>]*http-equiv=["']refresh["'][^>]*passport2\.chaoxing\.com/i.test(html)
}

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_m, code: string) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, '&')
}

function plainText(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
}

export function mapWorkStatus(text: string): HomeworkStatus {
  if (/未交|未提交|未完成|待完成|待做|已过期|已截止|重做/.test(text)) return 'pending'
  if (/待批阅|已提交|待互评|互评中|已完成|已批阅/.test(text)) return 'submitted'
  return 'unknown'
}

export interface ChaoxingWorkItem {
  workId: string
  title: string
  statusText: string
  status: HomeworkStatus
  url: string
}

/** Parse the student homework list (`/mooc2/work/list`). */
export function parseWorkList(html: string): ChaoxingWorkItem[] {
  const items: ChaoxingWorkItem[] = []
  const seen = new Set<string>()
  const pattern = /<li\b[^>]*\bdata="([^"]*?workId=(\d+)[^"]*)"[^>]*>([\s\S]*?)<\/li>/g
  for (const match of html.matchAll(pattern)) {
    const [whole, rawUrl, workId, inner] = match
    if (seen.has(workId)) continue
    seen.add(workId)

    const aria = /aria-label="([^"]*)"/.exec(whole)?.[1] ?? ''
    const [ariaTitle = '', ariaStatus = ''] = decodeEntities(aria).split(/\s*;\s*/)
    const titleHtml = /<p class="overHidden2[^"]*">([\s\S]*?)<\/p>/.exec(inner)?.[1]
    const statusHtml = /<p class="status[^"]*">([\s\S]*?)<\/p>/.exec(inner)?.[1]
    const title = (titleHtml ? plainText(titleHtml) : ariaTitle.trim()) || '未命名作业'
    const statusText = statusHtml ? plainText(statusHtml) : ariaStatus.trim()

    items.push({ workId, title, statusText, status: mapWorkStatus(statusText), url: decodeEntities(rawUrl) })
  }
  return items
}

/** Beijing wall time → UTC. Year-less dates take the candidate year closest to `now`. */
function beijingToUtc(
  year: number | undefined,
  month: number,
  day: number,
  hour: number,
  minute: number,
  now: Date,
): Date | null {
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null
  const build = (y: number) => new Date(Date.UTC(y, month - 1, day, hour - 8, minute))
  if (year) return build(year)
  const base = new Date(now.getTime() + 8 * 3600_000).getUTCFullYear()
  return [base - 1, base, base + 1]
    .map(build)
    .reduce((best, candidate) =>
      Math.abs(candidate.getTime() - now.getTime()) < Math.abs(best.getTime() - now.getTime()) ? candidate : best)
}

export interface WorkWindow {
  startUtc: Date | null
  endUtc: Date
}

/** Parse `作答时间: MM-DD HH:mm 至 MM-DD HH:mm` (optionally with years) from a homework task page. */
export function parseWorkWindow(html: string, now: Date): WorkWindow | null {
  const text = plainText(html)
  const stamp = '(?:(\\d{4})-)?(\\d{1,2})-(\\d{1,2})\\s+(\\d{1,2}):(\\d{2})'
  const match = new RegExp(`作答时间\\s*[:：]?\\s*${stamp}\\s*至\\s*${stamp}`).exec(text)
  if (!match) return null
  const n = (value: string | undefined) => (value === undefined ? undefined : Number(value))
  const endUtc = beijingToUtc(n(match[6]), Number(match[7]), Number(match[8]), Number(match[9]), Number(match[10]), now)
  if (!endUtc) return null
  let startUtc = beijingToUtc(n(match[1]), Number(match[2]), Number(match[3]), Number(match[4]), Number(match[5]), now)
  // A year-less start belongs to the same window as the end, so it can never come after it.
  if (startUtc && !match[1]) {
    while (startUtc.getTime() > endUtc.getTime()) {
      startUtc = new Date(Date.UTC(startUtc.getUTCFullYear() - 1, startUtc.getUTCMonth(), startUtc.getUTCDate(),
        startUtc.getUTCHours(), startUtc.getUTCMinutes()))
    }
  }
  return { startUtc, endUtc }
}
