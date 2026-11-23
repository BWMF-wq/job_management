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
    if (path === '/sync') { synced = true; return json({ jobs: [{ id: 'job-2', platform: 'chaoxing', status: 'completed', startedAt: '2026-11-22T01:00:00Z', finishedAt: '2026-11-22T01:00:01Z', error: null }] }) }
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
  expect(await screen.findByText('待检查')).toBeTruthy()
  expect(calls).toContain('POST /auth/login')
  expect(calls).toContain('GET /connections')

  await user.click(screen.getByRole('button', { name: '同步日志' }))
  expect(await screen.findByText('1 次平台同步')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '发起同步' }))
  await waitFor(() => expect(calls.filter(call => call === 'POST /sync').length).toBe(1))
  expect(await screen.findByText('2 次平台同步')).toBeTruthy()
  expect(await screen.findByText('同步任务已完成。')).toBeTruthy()
})

it('API 模式：平台未接入时同步如实显示已跳过，不提示完成', async () => {
  const skipped = {
    id: 'job-9', platform: 'educoder', status: 'skipped', startedAt: '2026-11-22T01:00:00Z', finishedAt: '2026-11-22T01:00:00Z',
    error: 'educoder 平台尚未接入，本次未拉取数据',
  }
  let synced = false
  mockApi(path => {
    if (path === '/auth/me') return json({ message: 'unauthorized' }, false, 401)
    if (path === '/auth/login') return json({ token: 'tok', user: { id: 'u1', email: 'student@example.com', createdAt: '2026-11-22T00:00:00Z' } })
    if (path === '/connections') return json({ connections: [{ id: 'conn-9', platform: 'educoder', sessionStatus: 'unknown', lastSyncedAt: null, createdAt: '2026-11-22T00:00:00Z' }] })
    if (path === '/sync-jobs') return json({ jobs: synced ? [skipped] : [] })
    if (path === '/sync') { synced = true; return json({ jobs: [skipped] }) }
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

  await user.click(screen.getByRole('button', { name: '同步日志' }))
  await user.click(screen.getByRole('button', { name: '发起同步' }))
  expect(await screen.findByText('本次同步没有拉取到平台数据，详情见同步日志。')).toBeTruthy()
  expect(screen.getByText('已跳过')).toBeTruthy()
  expect(screen.getByText('educoder 平台尚未接入，本次未拉取数据')).toBeTruthy()
  expect(screen.queryByText('同步任务已完成。')).toBeNull()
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

it('API 模式：登录过期的连接给出提示，更新凭证后重新检查并显示有效', async () => {
  const calls: string[] = []
  const bodies: Record<string, unknown> = {}
  const connection = {
    id: 'conn-1', platform: 'chaoxing', sessionStatus: 'expired', lastSyncedAt: null, createdAt: '2026-11-22T00:00:00Z',
  }
  mockApi((path, init) => {
    const method = init?.method ?? 'GET'
    calls.push(`${method} ${path}`)
    if (init?.body) bodies[`${method} ${path}`] = JSON.parse(String(init.body))
    if (path === '/auth/me') return json({ message: 'unauthorized' }, false, 401)
    if (path === '/auth/login') return json({ token: 'tok', user: { id: 'u1', email: 'student@example.com', createdAt: '2026-11-22T00:00:00Z' } })
    if (path === '/connections') return json({ connections: [connection] })
    if (path === '/sync-jobs') return json({ jobs: [] })
    if (path === '/connections/conn-1' && method === 'PATCH') { connection.sessionStatus = 'unknown'; return json({ connection }) }
    if (path === '/connections/conn-1/check') { connection.sessionStatus = 'valid'; return json({ sessionStatus: 'valid' }) }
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

  expect(await screen.findByText('登录已过期')).toBeTruthy()
  expect(screen.getByText('登录已过期，请更新凭证后重新检查。')).toBeTruthy()

  await user.click(screen.getByRole('button', { name: '更新凭证' }))
  const input = screen.getByLabelText('平台凭证')
  expect(input.getAttribute('placeholder')).toBe('手机号:密码，或浏览器 Cookie')
  await user.type(input, 'demo-account:demo-phrase')
  await user.click(screen.getByRole('button', { name: '保存连接' }))

  expect(await screen.findByText('连接有效')).toBeTruthy()
  expect(calls).toContain('PATCH /connections/conn-1')
  expect(calls).toContain('POST /connections/conn-1/check')
  expect(bodies['PATCH /connections/conn-1']).toEqual({ credential: 'demo-account:demo-phrase' })
  expect(screen.queryByText('登录已过期，请更新凭证后重新检查。')).toBeNull()
  expect(screen.queryByLabelText('平台凭证')).toBeNull()
})
