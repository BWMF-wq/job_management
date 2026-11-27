import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { credentialProblem } from '../src/components/workspace/dashboard-panels'

const API_BASE = 'http://api.test'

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

/** Opens the add form of the platform whose window-login title appears, trying each add button in turn. */
async function openAddFormWith(user: ReturnType<typeof userEvent.setup>, title: string) {
  const buttons = screen.getAllByRole('button', { name: '添加连接' })
  for (const button of buttons) {
    await user.click(button)
    if (screen.queryByText(title)) return
  }
  throw new Error(`no add form shows ${title}`)
}

beforeEach(() => {
  vi.restoreAllMocks()
  vi.stubEnv('VITE_API_BASE', API_BASE)
})

it('credentialProblem requires the session cookies MOOC and 头歌 need', () => {
  expect(credentialProblem('icourse163', 'NTESSTUDYSI=a')).toBe('Cookie 缺少 STUDY_SESS 或 NTESSTUDYSI，请复制完整的 Cookie。')
  expect(credentialProblem('icourse163', 'STUDY_SESS=a; NTESSTUDYSI=b')).toBeNull()
  expect(credentialProblem('educoder', 'foo=1')).toBe('Cookie 缺少 _educoder_session，请复制完整的 Cookie。')
  expect(credentialProblem('educoder', '_educoder_session=x; autologin_trustie=y')).toBeNull()
  expect(credentialProblem('chaoxing', '13800000000:pass')).toBeNull()
})

it('头歌窗口登录：点按钮才打开窗口，登录成功后连接有效，前端从不接触 Cookie', async () => {
  const calls: string[] = []
  let confirmed = false
  let polls = 0
  const valid = { id: 'conn-2', platform: 'educoder', sessionStatus: 'valid', lastSyncedAt: null, createdAt: '2026-11-22T00:00:00Z' }
  mockApi((path, init) => {
    calls.push(`${init?.method ?? 'GET'} ${path}`)
    const base = baseRoutes(path, confirmed ? [valid] : [])
    if (base) return base
    if (path === '/connections/browser/educoder') return json({ sessionId: 'win-1', expiresAt: Date.now() + 300_000 })
    if (path === '/connections/browser/win-1') {
      polls += 1
      if (polls === 1) return json({ state: 'waiting' })
      confirmed = true
      return json({ state: 'confirmed', connection: valid })
    }
    return json({}, false, 404)
  })

  const user = await signIn()
  await openAddFormWith(user, '窗口登录头歌')
  expect(calls.some(call => call.startsWith('POST /connections/browser/'))).toBe(false)

  await user.click(screen.getByRole('button', { name: '打开登录窗口' }))
  expect(await screen.findByText('请在弹出的窗口里完成登录')).toBeTruthy()
  expect(await screen.findByText('连接有效', {}, { timeout: 5000 })).toBeTruthy()
  expect(calls).toContain('POST /connections/browser/educoder')
  await waitFor(() => expect(screen.queryByLabelText('平台凭证')).toBeNull())
  expect(calls.some(call => call === 'POST /connections' || call.startsWith('PATCH '))).toBe(false)
}, 12_000)

it('MOOC 窗口登录：窗口被关闭时提示，可重新打开；缺字段的 Cookie 不会提交', async () => {
  const calls: string[] = []
  mockApi((path, init) => {
    calls.push(`${init?.method ?? 'GET'} ${path}`)
    const base = baseRoutes(path, [])
    if (base) return base
    if (path === '/connections/browser/icourse163') return json({ sessionId: 'win-9', expiresAt: 0 })
    if (path === '/connections/browser/win-9') return json({ state: 'cancelled', message: '登录窗口已关闭' })
    return json({}, false, 404)
  })

  const user = await signIn()
  await openAddFormWith(user, '窗口登录中国大学 MOOC')
  await user.click(screen.getByRole('button', { name: '打开登录窗口' }))
  expect(await screen.findByText('登录窗口已关闭', {}, { timeout: 4000 })).toBeTruthy()
  expect(screen.getByRole('button', { name: '重新打开登录窗口' })).toBeTruthy()

  await user.type(screen.getByLabelText('平台凭证'), 'NTESSTUDYSI=only')
  await user.click(screen.getByRole('button', { name: '保存连接' }))
  expect(await screen.findByText('Cookie 缺少 STUDY_SESS 或 NTESSTUDYSI，请复制完整的 Cookie。')).toBeTruthy()
  expect(calls).not.toContain('POST /connections')
}, 12_000)
