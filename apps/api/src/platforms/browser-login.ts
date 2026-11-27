import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { EDUCODER_ENDPOINTS, EDUCODER_USER_AGENT } from './educoder/endpoints'
import { parseUserLogin } from './educoder/parsers'

/**
 * Window login for platforms whose QR code lives behind a third-party OAuth page (MOOC, 头歌):
 * a real local browser window opens on the platform's own login page, the user logs in there
 * (scan or otherwise), and the resulting session cookies are captured. 课序 never sees a password.
 */

export type BrowserLoginPlatform = 'icourse163' | 'educoder'
export type BrowserLoginState = 'waiting' | 'confirmed' | 'expired' | 'cancelled' | 'failed'

export interface BrowserCookie {
  name: string
  value: string
  domain: string
}

/** One login window; implemented with playwright-core in production and faked in tests. */
export interface LoginWindow {
  cookies(): Promise<BrowserCookie[]>
  /** URL of the most recent tab. */
  url(): string
  isClosed(): boolean
  close(): Promise<void>
}

export type WindowLauncher = (url: string) => Promise<LoginWindow>

/**
 * Confirms that a captured cookie really belongs to a signed-in user. Needed because some
 * platforms (头歌) hand guests a session cookie with the same name as a logged-in one.
 */
export type SessionVerifier = (platform: BrowserLoginPlatform, cookie: string) => Promise<boolean>

interface LoginTarget {
  url: string
  domain: string
  /** Paths that still mean "not logged in yet". */
  loginPaths: readonly string[]
  /** Cookies that must exist before the session counts as logged in. */
  required: readonly string[]
}

export const BROWSER_LOGIN_TARGETS: Record<BrowserLoginPlatform, LoginTarget> = {
  icourse163: {
    url: 'https://www.icourse163.org/member/login.htm',
    domain: 'icourse163.org',
    loginPaths: ['/member/login', '/passport'],
    required: ['STUDY_SESS', 'NTESSTUDYSI'],
  },
  educoder: {
    url: 'https://www.educoder.net/login',
    domain: 'educoder.net',
    loginPaths: ['/login', '/register', '/oauth'],
    required: ['_educoder_session'],
  },
}

export function isBrowserLoginPlatform(value: string): value is BrowserLoginPlatform {
  return Object.prototype.hasOwnProperty.call(BROWSER_LOGIN_TARGETS, value)
}

function onDomain(host: string, domain: string): boolean {
  const clean = host.replace(/^\./, '').toLowerCase()
  return clean === domain || clean.endsWith(`.${domain}`)
}

/** True once the window is back on the platform itself and off its login pages (not on an OAuth page). */
export function isLoggedInUrl(platform: BrowserLoginPlatform, url: string): boolean {
  const target = BROWSER_LOGIN_TARGETS[platform]
  try {
    const parsed = new URL(url)
    if (!onDomain(parsed.hostname, target.domain)) return false
    return !target.loginPaths.some(path => parsed.pathname.startsWith(path))
  } catch {
    return false
  }
}

/** Cookie header built from the platform's cookies, or null while a required login cookie is missing. */
export function sessionCookieHeader(platform: BrowserLoginPlatform, cookies: BrowserCookie[]): string | null {
  const target = BROWSER_LOGIN_TARGETS[platform]
  const picked = new Map<string, string>()
  for (const cookie of cookies) {
    if (cookie.value && onDomain(cookie.domain, target.domain)) picked.set(cookie.name, cookie.value)
  }
  if (!target.required.every(name => picked.has(name))) return null
  return [...picked].map(([name, value]) => `${name}=${value}`).join('; ')
}

/** Production verifier: asks the platform who the cookie belongs to. */
export const verifyPlatformSession: SessionVerifier = async (platform, cookie) => {
  if (platform !== 'educoder') return true
  try {
    const response = await fetch(`${EDUCODER_ENDPOINTS.origin}${EDUCODER_ENDPOINTS.userInfo}`, {
      headers: { Cookie: cookie, 'User-Agent': EDUCODER_USER_AGENT, Referer: `${EDUCODER_ENDPOINTS.web}/`, Origin: EDUCODER_ENDPOINTS.web },
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) return false
    return parseUserLogin(await response.text()) !== null
  } catch {
    return false
  }
}

const BROWSER_CANDIDATES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/microsoft-edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
]

export function findLocalBrowser(): string | null {
  const override = process.env.BROWSER_LOGIN_EXECUTABLE
  if (override && existsSync(override)) return override
  return BROWSER_CANDIDATES.find(path => existsSync(path)) ?? null
}

/** Opens the user's installed Edge/Chrome with a fresh, throwaway profile. */
export function createLocalBrowserLauncher(): WindowLauncher {
  return async url => {
    const executablePath = findLocalBrowser()
    if (!executablePath) throw new Error('没有找到本机的 Edge 或 Chrome，无法打开登录窗口')
    const { chromium } = await import('playwright-core')
    const browser = await chromium.launch({
      executablePath,
      headless: false,
      ignoreDefaultArgs: ['--enable-automation'],
      args: ['--window-size=560,800', '--no-first-run', '--no-default-browser-check', '--disable-blink-features=AutomationControlled'],
    })
    const context = await browser.newContext({ viewport: null, locale: 'zh-CN' })
    const page = await context.newPage()
    let closed = false
    browser.on('disconnected', () => { closed = true })
    void page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 }).catch(() => undefined)
    return {
      async cookies() {
        return (await context.cookies()).map(cookie => ({ name: cookie.name, value: cookie.value, domain: cookie.domain }))
      },
      url() {
        const pages = context.pages()
        return pages.length ? pages[pages.length - 1].url() : ''
      },
      isClosed() {
        return closed || context.pages().length === 0
      },
      async close() {
        closed = true
        await browser.close().catch(() => undefined)
      },
    }
  }
}

export interface BrowserStartResult {
  sessionId: string
  expiresAt: number
}

export interface BrowserPollResult {
  state: BrowserLoginState
  platform?: BrowserLoginPlatform
  message?: string
  /** Present only once, when state is `confirmed`. */
  cookie?: string
}

interface BrowserSession {
  ownerId: string
  platform: BrowserLoginPlatform
  window: LoginWindow
  expiresAt: number
}

export interface BrowserLoginOptions {
  launcher?: WindowLauncher
  /** Checks a candidate cookie before it is accepted; without one any cookie with the required names counts. */
  verify?: SessionVerifier
  now?: () => number
  ttlMs?: number
}

const DEFAULT_TTL_MS = 5 * 60_000

export class BrowserLogin {
  private readonly sessions = new Map<string, BrowserSession>()
  private readonly launcher: WindowLauncher
  private readonly verify?: SessionVerifier
  private readonly now: () => number
  private readonly ttlMs: number

  constructor(options: BrowserLoginOptions = {}) {
    this.launcher = options.launcher ?? createLocalBrowserLauncher()
    this.verify = options.verify
    this.now = options.now ?? Date.now
    this.ttlMs = options.ttlMs ?? DEFAULT_TTL_MS
  }

  async start(ownerId: string, platform: BrowserLoginPlatform): Promise<BrowserStartResult> {
    await this.sweep()
    // One window per user and platform: a new attempt replaces the old one.
    for (const [id, session] of this.sessions) {
      if (session.ownerId === ownerId && session.platform === platform) await this.drop(id)
    }
    const window = await this.launcher(BROWSER_LOGIN_TARGETS[platform].url)
    const sessionId = randomUUID()
    const expiresAt = this.now() + this.ttlMs
    this.sessions.set(sessionId, { ownerId, platform, window, expiresAt })
    setTimeout(() => void this.sweep(), this.ttlMs + 1_000).unref?.()
    return { sessionId, expiresAt }
  }

  async poll(ownerId: string, sessionId: string): Promise<BrowserPollResult> {
    const session = this.sessions.get(sessionId)
    if (!session || session.ownerId !== ownerId) return { state: 'expired' }
    const { platform, window } = session
    if (session.expiresAt <= this.now()) {
      await this.drop(sessionId)
      return { state: 'expired', platform }
    }
    if (window.isClosed()) {
      this.sessions.delete(sessionId)
      return { state: 'cancelled', platform, message: '登录窗口已关闭' }
    }
    let cookie: string | null = null
    try {
      if (isLoggedInUrl(platform, window.url())) cookie = sessionCookieHeader(platform, await window.cookies())
    } catch {
      await this.drop(sessionId)
      return { state: 'cancelled', platform, message: '登录窗口已关闭' }
    }
    if (!cookie) return { state: 'waiting', platform }
    // A guest cookie looks like a real one; keep waiting until the platform recognises the user.
    if (this.verify && !(await this.verify(platform, cookie))) return { state: 'waiting', platform }
    if (!this.sessions.has(sessionId)) return { state: 'expired', platform }
    await this.drop(sessionId)
    return { state: 'confirmed', platform, cookie }
  }

  async cancel(ownerId: string, sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId)
    if (session && session.ownerId === ownerId) await this.drop(sessionId)
  }

  /** Nest lifecycle hook: never leave windows behind when the API stops. */
  async onModuleDestroy(): Promise<void> {
    await Promise.all([...this.sessions.keys()].map(id => this.drop(id)))
  }

  private async drop(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId)
    this.sessions.delete(sessionId)
    if (session) await session.window.close().catch(() => undefined)
  }

  private async sweep(): Promise<void> {
    const now = this.now()
    for (const [id, session] of this.sessions) {
      if (session.expiresAt <= now || session.window.isClosed()) await this.drop(id)
    }
  }
}
