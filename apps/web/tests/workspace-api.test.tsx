import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'

const API_BASE = 'http://api.test'

interface FakeResponse {
  ok: boolean
  status: number
  body: unknown
}

function mockApi(handler: (path: string, init?: RequestInit) => FakeResponse | Promise<FakeResponse>) {
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input)
    const path = url.startsWith(API_BASE) ? url.slice(API_BASE.length) : url
    const result = await handler(path, init)
    return {
      ok: result.ok,
      status: result.status,
      json: async () => result.body,
    } as Response
  })
  return spy
}

function json(body: unknown, ok = true, status = 200): FakeResponse {
  return { ok, status, body }
}

beforeEach(() => {
  vi.stubEnv('VITE_API_BASE', API_BASE)
})

it('API 模式：登录成功后显示账号，并能查看连接与同步日志并发起同步', async () => {
  const calls: string[] = []
  let synced = false
  const connection = {
    id: 'conn-1', platform: 'chaoxing', sessionStatus: 'unknown', lastSyncedAt: null, createdAt: '2026-11-22T00:00:00Z',
  }
  mockApi((path, init) => {
    calls.push(`${init?.method ?? 'GET'} ${path}`)
    if (path === '/auth/me') return json({ message: 'unauthorized' }, false, 401)
    if (path === '/auth/login') return json({ token: 'tok', user: { id: 'u1', email: 'student@example.com', createdAt: '2026-11-22T00:00:00Z' } })
    if (path === '/connections') return json({ connections: [connection] })
    if (path === '/sync-jobs') return json({ jobs: [
      { id: 'job-1', platform: 'chaoxing', status: 'completed', startedAt: '2026-11-22T00:00:00Z', finishedAt: '2026-11-22T00:00:01Z', error: null },
      ...(synced ? [{ id: 'job-2', platform: 'chaoxing', status: 'completed', startedAt: '2026-11-22T01:00:00Z', finishedAt: '2026-11-22T01:00:01Z', error: null }] : []),
    ] })
    if (path === '/sync') { synced = true; return json({ job: { id: 'job-2', platform: 'chaoxing', status: 'completed', startedAt: '2026-11-22T01:00:00Z', finishedAt: '2026-11-22T01:00:01Z', error: null } }) }
    return json({}, false, 404)
  })

  const { default: App } = await import('../src/App')
  const user = userEvent.setup()
  render(<App />)

  await user.click(screen.getByRole('button', { name: '登录', exact: true }))
  const dialog = screen.getByRole('dialog', { name: '登录课序' })
  await user.type(within(dialog).getByLabelText('邮箱'), 'student@example.com')
  await user.type(within(dialog).getByLabelText('密码', { exact: true }), 'password')
  await user.click(within(dialog).getByRole('button', { name: '登录', exact: true }))

  expect(await screen.findByText('已登录：student@example.com')).toBeTruthy()
  expect(await screen.findByText('状态：unknown')).toBeTruthy()
  expect(calls).toContain('POST /auth/login')
  expect(calls).toContain('GET /connections')

  await user.click(screen.getByRole('button', { name: '同步日志' }))
  expect(await screen.findByText('1 次平台同步')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '发起同步' }))
  await waitFor(() => expect(calls.filter(call => call === 'POST /sync').length).toBe(1))
  expect(await screen.findByText('2 次平台同步')).toBeTruthy()
})

it('API 模式：登录失败显示服务端错误且不伪造登录态', async () => {
  mockApi(path => {
    if (path === '/auth/me') return json({ message: 'unauthorized' }, false, 401)
    if (path === '/auth/login') return json({ message: '邮箱或密码不正确' }, false, 401)
    return json({}, false, 404)
  })

  const { default: App } = await import('../src/App')
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: '登录', exact: true }))
  const dialog = screen.getByRole('dialog', { name: '登录课序' })
  await user.type(within(dialog).getByLabelText('邮箱'), 'student@example.com')
  await user.type(within(dialog).getByLabelText('密码', { exact: true }), 'wrong')
  await user.click(within(dialog).getByRole('button', { name: '登录', exact: true }))

  expect(await within(dialog).findByRole('alert')).toHaveProperty('textContent', '邮箱或密码不正确')
  expect(screen.queryByText(/已登录/)).toBeNull()
})
