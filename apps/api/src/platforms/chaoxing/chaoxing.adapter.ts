import { createCipheriv } from 'node:crypto'
import axios from 'axios'
import { wrapper } from 'axios-cookiejar-support'
import { CookieJar } from 'tough-cookie'
import type { SessionState } from '@deadline/contracts'
import type { CourseRef, RawHomework } from '../../common/homework.model'
import type { PlatformAdapter, PlatformConnectionContext } from '../platform.adapter'
import {
  CHAOXING_ENDPOINTS,
  CHAOXING_LOGIN_AES_KEY,
  CHAOXING_LOGIN_FIELDS,
  CHAOXING_USER_AGENT,
} from './endpoints'
import {
  decodeCourseKey,
  looksLikeLoginPage,
  parseCourseList,
  parseCredential,
  parseWorkEnc,
  parseWorkList,
  parseWorkWindow,
  safeJson,
  type WorkWindow,
} from './parsers'

export interface ChaoxingHttpResponse {
  status: number
  data: string
}

/** Minimal cookie-keeping HTTP surface the adapter needs; one instance per connection. */
export interface ChaoxingHttp {
  get(url: string, params?: Record<string, string | number>): Promise<ChaoxingHttpResponse>
  postForm(url: string, form: Record<string, string>, headers?: Record<string, string>): Promise<ChaoxingHttpResponse>
  setCookieHeader(cookie: string): Promise<void>
}

export function createChaoxingHttp(): ChaoxingHttp {
  const jar = new CookieJar()
  const client = wrapper(axios.create({
    jar,
    withCredentials: true,
    timeout: 20_000,
    maxRedirects: 5,
    responseType: 'text',
    transformResponse: [(data: unknown) => data],
    validateStatus: () => true,
    headers: { 'User-Agent': CHAOXING_USER_AGENT },
  }))
  return {
    async get(url, params) {
      const response = await client.get(url, { params, headers: { Referer: 'https://mooc1.chaoxing.com/' } })
      return { status: response.status, data: String(response.data ?? '') }
    },
    async postForm(url, form, headers) {
      const response = await client.post(url, new URLSearchParams(form).toString(), {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', ...headers },
      })
      return { status: response.status, data: String(response.data ?? '') }
    },
    async setCookieHeader(cookie) {
      for (const part of cookie.split(';')) {
        const pair = part.trim()
        if (!pair.includes('=')) continue
        await jar.setCookie(`${pair}; Domain=.chaoxing.com; Path=/`, 'https://i.chaoxing.com/')
      }
    },
  }
}

export function encryptLoginField(text: string): string {
  const key = Buffer.from(CHAOXING_LOGIN_AES_KEY, 'utf8')
  const cipher = createCipheriv('aes-128-cbc', key, key)
  return Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]).toString('base64')
}

export interface ChaoxingAdapterOptions {
  http?: ChaoxingHttp
  now?: () => Date
  /** Pause between page requests, to stay polite to the platform. */
  delayMs?: number
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const SESSION_LOST = '学习通登录已失效，请更新平台凭证'

export class ChaoxingAdapter implements PlatformAdapter {
  readonly code = 'chaoxing' as const
  private readonly http: ChaoxingHttp
  private readonly now: () => Date
  private readonly delayMs: number
  private session: Promise<SessionState> | null = null
  private courses: CourseRef[] = []

  constructor(private readonly context: PlatformConnectionContext, options: ChaoxingAdapterOptions = {}) {
    this.http = options.http ?? createChaoxingHttp()
    this.now = options.now ?? (() => new Date())
    this.delayMs = options.delayMs ?? 300
  }

  /** Logs in (or applies the cookie) once per adapter and confirms by loading the course list. */
  checkSession(): Promise<SessionState> {
    this.session ??= this.establishSession()
    return this.session
  }

  async fetchCourses(): Promise<CourseRef[]> {
    await this.requireSession()
    return [...this.courses]
  }

  async fetchHomeworks(course: CourseRef): Promise<RawHomework[]> {
    await this.requireSession()
    const key = decodeCourseKey(course.externalId)
    if (!key) throw new Error(`无法识别的学习通课程编号：${course.externalId}`)

    await this.pause()
    const middle = await this.http.get(CHAOXING_ENDPOINTS.courseMiddle, {
      courseid: key.courseId, clazzid: key.clazzId, cpi: key.cpi, ismooc2: 1, v: 2,
    })
    const workEnc = parseWorkEnc(middle.data)
    if (!workEnc) {
      if (looksLikeLoginPage(middle.data)) throw new Error(SESSION_LOST)
      return [] // course without a homework module
    }

    await this.pause()
    const list = await this.http.get(CHAOXING_ENDPOINTS.workListWithEnc, {
      courseId: key.courseId, classId: key.clazzId, cpi: key.cpi, ut: 's', enc: workEnc,
    })
    if (looksLikeLoginPage(list.data)) throw new Error(SESSION_LOST)

    const homeworks: RawHomework[] = []
    for (const item of parseWorkList(list.data)) {
      let window: WorkWindow | null = null
      // Deadlines live on each task page; only pending work needs one, so skip the rest.
      if (item.status === 'pending') {
        await this.pause()
        window = parseWorkWindow((await this.http.get(item.url)).data, this.now())
      }
      homeworks.push({
        externalId: `${key.clazzId}_${item.workId}`,
        title: item.title,
        courseKey: course.name,
        deadlineUtc: window?.endUtc ?? null,
        status: item.status,
        sourceUrl: item.url,
        raw: {
          workId: item.workId,
          courseId: key.courseId,
          clazzId: key.clazzId,
          statusText: item.statusText,
          startUtc: window?.startUtc?.toISOString() ?? null,
        },
      })
    }
    return homeworks
  }

  private async requireSession(): Promise<void> {
    const state = await this.checkSession()
    if (state !== 'valid') throw new Error(`学习通登录状态不可用（${state}）`)
  }

  private async establishSession(): Promise<SessionState> {
    const credential = parseCredential(this.context.credential)
    if (!credential) return 'unknown'

    if (credential.kind === 'cookie') {
      await this.http.setCookieHeader(credential.cookie)
    } else {
      const form: Record<string, string> = {
        fid: '-1',
        refer: 'https://i.chaoxing.com',
        t: 'true',
        forbidotherlogin: '0',
        validate: '',
        doubleFactorLogin: '0',
        independentId: '0',
        independentNameId: '0',
      }
      form[CHAOXING_LOGIN_FIELDS.account] = encryptLoginField(credential.account)
      form[CHAOXING_LOGIN_FIELDS.phrase] = encryptLoginField(credential.phrase)
      const response = await this.http.postForm(CHAOXING_ENDPOINTS.login, form, {
        'X-Requested-With': 'XMLHttpRequest',
        Referer: 'https://passport2.chaoxing.com/login',
      })
      const body = safeJson(response.data) as { status?: boolean; msg2?: string; mes?: string } | null
      if (body?.status !== true) {
        const message = `${body?.msg2 ?? ''}${body?.mes ?? ''}`
        return /验证码|captcha|滑块|安全验证/i.test(message) ? 'captcha' : 'expired'
      }
    }

    const list = await this.http.get(CHAOXING_ENDPOINTS.courseList)
    const courses = parseCourseList(list.data)
    if (!courses) return 'expired'
    this.courses = courses
    return 'valid'
  }

  private async pause(): Promise<void> {
    if (this.delayMs > 0) await sleep(this.delayMs)
  }
}
