import type { HomeworkDto, PlatformCode } from '@deadline/contracts'

export const TOKEN_KEY = 'deadline.token'
export const USER_KEY = 'deadline.user'

export interface AuthUser {
  id: string
  email: string
  createdAt: string
}

export interface AuthResult {
  token: string
  user: AuthUser
}

export interface ConnectionDto {
  id: string
  platform: PlatformCode
  sessionStatus: 'valid' | 'expired' | 'captcha' | 'unknown'
  lastSyncedAt: string | null
  createdAt: string
}

export interface SyncJobDto {
  id: string
  platform: string
  status: string
  startedAt: string
  finishedAt: string | null
  error: string | null
}

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

/** 未配置 VITE_API_BASE 时前端保持本地模式，行为与既有测试契约一致。 */
export function apiEnabled(): boolean {
  return Boolean(import.meta.env.VITE_API_BASE)
}

function apiBase(): string {
  return String(import.meta.env.VITE_API_BASE ?? '').replace(/\/+$/, '')
}

function readToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function saveAuth(result: AuthResult): void {
  try {
    localStorage.setItem(TOKEN_KEY, result.token)
    localStorage.setItem(USER_KEY, JSON.stringify(result.user))
  } catch {
    // Storage may be unavailable; the in-memory session still works.
  }
}

export function clearAuth(): void {
  try {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(USER_KEY)
  } catch {
    // Ignore storage failures.
  }
}

export function readUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY)
    return raw ? JSON.parse(raw) as AuthUser : null
  } catch {
    return null
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = readToken()
  const response = await fetch(`${apiBase()}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  })
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const message = body && typeof body === 'object' && 'message' in body
      ? String((body as { message: unknown }).message)
      : `请求失败（${response.status}）`
    throw new ApiError(response.status, message)
  }
  return body as T
}

function post<T>(path: string, data: unknown = {}): Promise<T> {
  return request<T>(path, { method: 'POST', body: JSON.stringify(data) })
}

export function register(email: string, password: string) {
  return post<AuthResult>('/auth/register', { email, password })
}

export function login(email: string, password: string) {
  return post<AuthResult>('/auth/login', { email, password })
}

export function me() {
  return request<{ user: AuthUser }>('/auth/me')
}

export function listConnections() {
  return request<{ connections: ConnectionDto[] }>('/connections')
}

export function addConnection(platform: PlatformCode, credential: string) {
  return post<{ connection: ConnectionDto }>('/connections', { platform, credential })
}

export function removeConnection(id: string) {
  return request<{ ok: true }>(`/connections/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export function updateConnection(id: string, credential: string) {
  return request<{ connection: ConnectionDto }>(`/connections/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ credential }),
  })
}

export function checkConnection(id: string) {
  return post<{ sessionStatus: ConnectionDto['sessionStatus'] }>(`/connections/${encodeURIComponent(id)}/check`)
}

export type QrState = 'waiting' | 'scanned' | 'confirmed' | 'expired' | 'cancelled'

export interface QrStartDto {
  sessionId: string
  /** data: URL of the QR image. */
  image: string
  expiresAt: number
}

export interface QrPollDto {
  state: QrState
  nickname?: string
  message?: string
  /** Present once the scan is confirmed and the session has been saved server-side. */
  connection?: ConnectionDto
}

export function startChaoxingQr() {
  return post<QrStartDto>('/connections/qr/chaoxing')
}

export function pollChaoxingQr(sessionId: string) {
  return request<QrPollDto>(`/connections/qr/chaoxing/${encodeURIComponent(sessionId)}`)
}

export type BrowserLoginState = 'waiting' | 'confirmed' | 'expired' | 'cancelled' | 'failed'

export interface BrowserLoginPollDto {
  state: BrowserLoginState
  message?: string
  /** Present once the login is detected and the session has been saved server-side. */
  connection?: ConnectionDto
}

export function startBrowserLogin(platform: 'icourse163' | 'educoder') {
  return post<{ sessionId: string; expiresAt: number }>(`/connections/browser/${platform}`)
}

export function pollBrowserLogin(sessionId: string) {
  return request<BrowserLoginPollDto>(`/connections/browser/${encodeURIComponent(sessionId)}`)
}

export function cancelBrowserLogin(sessionId: string) {
  return request<{ ok: true }>(`/connections/browser/${encodeURIComponent(sessionId)}`, { method: 'DELETE' })
}

export function listSyncJobs() {
  return request<{ jobs: SyncJobDto[] }>('/sync-jobs')
}

export function triggerSync() {
  return post<{ jobs: SyncJobDto[] }>('/sync')
}

export function listHomeworks() {
  return request<{ homeworks: HomeworkDto[] }>('/homeworks')
}
