import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

const API_BASE = 'http://api.test'
const QR_IMAGE = 'data:image/jpeg;base64,AQID'

interface FakeResponse { ok: boolean; status: number; body: unknown }
const json = (body: unknown, ok = true, status = 200): FakeResponse => ({ ok, status, body })

function mockApi(handler: (path: string, init?: RequestInit) => FakeResponse) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input)
    const result = handler(url.startsWith(API_BASE) ? url.slice(API_BASE.length) : url, init)
    return { ok: result.ok, status: result.status, json: async () => result.body } as Response
  })
}

async function signIn() {
  const { default: App } = await import('../src/App')
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: '登录', exact: true }))
  const dialog = screen.getByRole('dialog', { name: '登录课序' })
  await user.type(within(dialog).getByLabelText('邮箱'), 'student@example.com')
  await user.type(within(dialog).getByLabelText('密码', { exact: true }), 'password')
  await user.click(within(dialog).getByRole('button', { name: '登录', exact: true }))
  expect(await screen.findByText('已登录：student@example.com')).toBeTruthy()
  return user
}

function baseRoutes(path: string, connections: unknown[]): FakeResponse | null {
  if (path === '/auth/me') return json({ message: 'unauthorized' }, false, 401)
  if (path === '/auth/login') return json({ token: 'tok', user: { id: 'u1', email: 'student@example.com', createdAt: '2026-11-22T00:00:00Z' } })
  if (path === '/connections') return json({ connections })
  if (path === '/sync-jobs') return json({ jobs: [] })
  return null
}

beforeEach(() => {
  vi.restoreAllMocks()
  vi.stubEnv('VITE_API_BASE', API_BASE)
})

it('学习通扫码：显示二维码，确认后连接变为有效，且前端从不接触 Cookie', async () => {
  const calls: string[] = []
  let confirmed = false
  let polls = 0
  const valid = { id: 'conn-1', platform: 'chaoxing', sessionStatus: 'valid', lastSyncedAt: null, createdAt: '2026-11-22T00:00:00Z' }
  mockApi((path, init) => {
    calls.push(`${init?.method ?? 'GET'} ${path}`)
    const base = baseRoutes(path, confirmed ? [valid] : [])
    if (base) return base
    if (path === '/connections/qr/chaoxing') return json({ sessionId: 'qr-1', image: QR_IMAGE, expiresAt: Date.now() + 300_000 })
    if (path === '/connections/qr/chaoxing/qr-1') {
      polls += 1
      if (polls === 1) return json({ state: 'waiting' })
      confirmed = true
      return json({ state: 'confirmed', connection: valid })
    }
    return json({}, false, 404)
  })

  const user = await signIn()
  await user.click(screen.getAllByRole('button', { name: '添加连接' })[0])

  expect(await screen.findByText('请用学习通 App 扫码')).toBeTruthy()
  expect(screen.getByText('扫码连接学习通')).toBeTruthy()
  expect(await screen.findByText('连接有效', {}, { timeout: 4000 })).toBeTruthy()
  expect(calls).toContain('POST /connections/qr/chaoxing')
  expect(calls).toContain('GET /connections/qr/chaoxing/qr-1')
  // The credential form closes and no credential was ever sent from the browser.
  await waitFor(() => expect(screen.queryByLabelText('平台凭证')).toBeNull())
  expect(calls.some(call => call === 'POST /connections' || call.startsWith('PATCH '))).toBe(false)
}, 10_000)

it('学习通扫码：已扫码时提示在手机上确认；二维码过期后可以刷新', async () => {
  let starts = 0
  let polls = 0
  mockApi(path => {
    const base = baseRoutes(path, [])
    if (base) return base
    if (path === '/connections/qr/chaoxing') { starts += 1; return json({ sessionId: `qr-${starts}`, image: QR_IMAGE, expiresAt: 0 }) }
    if (path.startsWith('/connections/qr/chaoxing/')) {
      polls += 1
      return polls === 1 ? json({ state: 'scanned', nickname: '小明' }) : json({ state: 'expired' })
    }
    return json({}, false, 404)
  })

  const user = await signIn()
  await user.click(screen.getAllByRole('button', { name: '添加连接' })[0])

  expect(await screen.findByText('已扫码，请在手机上确认登录 · 小明')).toBeTruthy()
  expect(screen.getByRole('img', { name: '学习通登录二维码' }).getAttribute('src')).toBe(QR_IMAGE)

  expect(await screen.findByText('二维码已过期', {}, { timeout: 4000 })).toBeTruthy()
  expect(screen.queryByRole('img', { name: '学习通登录二维码' })).toBeNull()
  await user.click(screen.getByRole('button', { name: '刷新二维码' }))
  await waitFor(() => expect(starts).toBe(2))
}, 10_000)

it('学习通扫码：生成失败时说明原因，凭证表单仍可作为兜底', async () => {
  mockApi(path => {
    const base = baseRoutes(path, [])
    if (base) return base
    if (path === '/connections/qr/chaoxing') return json({ message: '学习通登录页结构已变化，暂时无法生成二维码' }, false, 500)
    return json({}, false, 404)
  })

  const user = await signIn()
  await user.click(screen.getAllByRole('button', { name: '添加连接' })[0])

  expect(await screen.findByText('二维码获取失败 · 学习通登录页结构已变化，暂时无法生成二维码')).toBeTruthy()
  expect(screen.getByLabelText('平台凭证')).toBeTruthy()
  expect(screen.getByRole('button', { name: '刷新二维码' })).toBeTruthy()
})

it('MOOC 和头歌不显示学习通二维码', async () => {
  mockApi(path => baseRoutes(path, []) ?? json({}, false, 404))
  const user = await signIn()
  await user.click(screen.getAllByRole('button', { name: '添加连接' })[1])
  expect(screen.getByLabelText('平台凭证')).toBeTruthy()
  expect(screen.queryByText('扫码连接学习通')).toBeNull()
})
