import { randomUUID } from 'node:crypto'
import axios from 'axios'
import { wrapper } from 'axios-cookiejar-support'
import { CookieJar } from 'tough-cookie'
import { CHAOXING_USER_AGENT } from './endpoints'

const PASSPORT = 'https://passport2.chaoxing.com'
const LOGIN_PAGE = `${PASSPORT}/login?fid=&newversion=true&refer=https%3A%2F%2Fi.chaoxing.com`
const SESSION_TTL_MS = 5 * 60_000

export type QrState = 'waiting' | 'scanned' | 'confirmed' | 'expired' | 'cancelled'

export interface QrStartResult {
  sessionId: string
  /** data: URL of the QR image, ready for an <img src>. */
  image: string
  expiresAt: number
}

export interface QrPollResult {
  state: QrState
  nickname?: string
  message?: string
  /** Present only once, when state is `confirmed`. */
  cookie?: string
}

/** HTTP surface used by the QR flow; one instance (and cookie jar) per login attempt. */
export interface QrHttp {
  getText(url: string): Promise<string>
  getImage(url: string): Promise<{ contentType: string; data: Buffer }>
  postForm(url: string, form: Record<string, string>): Promise<string>
  /** Cookie header for chaoxing.com built from everything the jar collected. */
  cookieHeader(): Promise<string>
}

export function createQrHttp(): QrHttp {
  const jar = new CookieJar()
  const client = wrapper(axios.create({
    jar,
    withCredentials: true,
    timeout: 15_000,
    maxRedirects: 5,
    validateStatus: () => true,
    headers: { 'User-Agent': CHAOXING_USER_AGENT, Referer: LOGIN_PAGE },
  }))
  return {
    async getText(url) {
      const response = await client.get(url, { responseType: 'text', transformResponse: [(d: unknown) => d] })
      return String(response.data ?? '')
    },
    async getImage(url) {
      const response = await client.get(url, { responseType: 'arraybuffer' })
      return {
        contentType: String(response.headers['content-type'] ?? 'image/png').split(';')[0],
        data: Buffer.from(response.data as ArrayBuffer),
      }
    },
    async postForm(url, form) {
      const response = await client.post(url, new URLSearchParams(form).toString(), {
        responseType: 'text',
        transformResponse: [(d: unknown) => d],
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest',
        },
      })
      return String(response.data ?? '')
    },
    async cookieHeader() {
      const seen = new Map<string, string>()
      for (const origin of ['https://passport2.chaoxing.com/', 'https://i.chaoxing.com/', 'https://mooc1.chaoxing.com/']) {
        for (const cookie of await jar.getCookies(origin)) seen.set(cookie.key, cookie.value)
      }
      return [...seen].map(([key, value]) => `${key}=${value}`).join('; ')
    },
  }
}

function hiddenValue(html: string, id: string): string | null {
  const tag = html.match(new RegExp(`<input[^>]*id=["']${id}["'][^>]*>`, 'i'))?.[0]
  return tag?.match(/value=["']([^"']*)["']/i)?.[1] || null
}

export function parseQrPage(html: string): { uuid: string; enc: string } | null {
  const uuid = hiddenValue(html, 'uuid')
  const enc = hiddenValue(html, 'enc')
  return uuid && enc ? { uuid, enc } : null
}

/** Maps the passport `getauthstatus/v2` JSON to a QR state (mirrors the official login page script). */
export function mapAuthStatus(body: unknown): Omit<QrPollResult, 'cookie'> {
  const data = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  if (data.status === true) return { state: 'confirmed' }
  const type = Number(data.type)
  if (type === 4) return { state: 'scanned', nickname: typeof data.nickname === 'string' ? data.nickname : undefined }
  if (type === 6) return { state: 'cancelled' }
  if (type === 2) return { state: 'expired' }
  if (type === 7) return { state: 'cancelled', message: typeof data.mes === 'string' ? data.mes : undefined }
  return { state: 'waiting' }
}

interface QrSession {
  ownerId: string
  uuid: string
  enc: string
  http: QrHttp
  expiresAt: number
}

export interface ChaoxingQrLoginOptions {
  httpFactory?: () => QrHttp
  now?: () => number
}

/** In-memory QR login sessions for 学习通; nothing here ever sees the user's password. */
export class ChaoxingQrLogin {
  private readonly sessions = new Map<string, QrSession>()
  private readonly httpFactory: () => QrHttp
  private readonly now: () => number

  constructor(options: ChaoxingQrLoginOptions = {}) {
    this.httpFactory = options.httpFactory ?? createQrHttp
    this.now = options.now ?? Date.now
  }

  async start(ownerId: string): Promise<QrStartResult> {
    this.sweep()
    const http = this.httpFactory()
    const page = parseQrPage(await http.getText(LOGIN_PAGE))
    if (!page) throw new Error('学习通登录页结构已变化，暂时无法生成二维码')
    const image = await http.getImage(`${PASSPORT}/createqr?uuid=${encodeURIComponent(page.uuid)}&fid=-1`)
    if (!image.contentType.startsWith('image/') || image.data.length === 0) {
      throw new Error('学习通二维码获取失败，请稍后重试')
    }
    const sessionId = randomUUID()
    const expiresAt = this.now() + SESSION_TTL_MS
    this.sessions.set(sessionId, { ownerId, ...page, http, expiresAt })
    return { sessionId, image: `data:${image.contentType};base64,${image.data.toString('base64')}`, expiresAt }
  }

  async poll(ownerId: string, sessionId: string): Promise<QrPollResult> {
    const session = this.sessions.get(sessionId)
    if (!session || session.ownerId !== ownerId) return { state: 'expired' }
    if (session.expiresAt <= this.now()) {
      this.sessions.delete(sessionId)
      return { state: 'expired' }
    }
    const raw = await session.http.postForm(`${PASSPORT}/getauthstatus/v2`, {
      enc: session.enc,
      uuid: session.uuid,
      doubleFactorLogin: '0',
      forbidotherlogin: '0',
    })
    let body: unknown = null
    try {
      body = JSON.parse(raw)
    } catch {
      body = null
    }
    const result = mapAuthStatus(body)
    if (result.state === 'confirmed') {
      this.sessions.delete(sessionId)
      const cookie = await session.http.cookieHeader()
      if (!cookie) return { state: 'expired', message: '扫码成功但未拿到登录状态，请重试' }
      return { ...result, cookie }
    }
    if (result.state === 'expired' || result.state === 'cancelled') this.sessions.delete(sessionId)
    return result
  }

  private sweep(): void {
    const now = this.now()
    for (const [id, session] of this.sessions) if (session.expiresAt <= now) this.sessions.delete(id)
  }
}
