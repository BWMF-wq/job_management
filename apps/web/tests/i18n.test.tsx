import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import App from '../src/App'
import { LocaleProvider, useI18n } from '../src/i18n/locale'
import { createInitialWorkspace } from '../src/data/homeworks'
import { saveWorkspace } from '../src/features/homework/storage'

const fixtureNow = Date.parse('2026-11-20T10:00:00Z')
function seedFixture() {
  vi.spyOn(Date, 'now').mockReturnValue(fixtureNow)
  saveWorkspace(localStorage, createInitialWorkspace(fixtureNow))
}

it('顶栏切换覆盖全局界面，用户内容保持原文', async () => {
  seedFixture()
  const user = userEvent.setup()
  render(<App />)
  expect(screen.getByRole('heading', { level: 1, name: '学习总览' })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '切换到英文' }))
  expect(screen.getByRole('heading', { level: 1, name: 'Learning overview' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Assignments', exact: true })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Sign in', exact: true })).toBeTruthy()
  expect(screen.getAllByText('Pending').length).toBeGreaterThan(0)
  expect(screen.getByText('Nov 20')).toBeTruthy()
  expect(document.documentElement.lang).toBe('en')
  expect(document.title).toBe('KeXu · Homework Manager')
  expect(screen.getByRole('button', { name: 'View assignment: 第 6 章：线性代数基础训练' })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Switch to Chinese' }))
  expect(screen.getByRole('heading', { level: 1, name: '学习总览' })).toBeTruthy()
  expect(document.documentElement.lang).toBe('zh-CN')
  expect(document.title).toBe('课序 · 作业管理')
})

it('英文模式覆盖主要页面、表单与认证入口', async () => {
  seedFixture()
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: '切换到英文' }))
  await user.click(screen.getByRole('button', { name: 'Add assignment', exact: true }))
  const addDialog = screen.getByRole('dialog')
  expect(within(addDialog).getByText('Add an assignment')).toBeTruthy()
  expect(within(addDialog).getByLabelText('Assignment title')).toBeTruthy()
  await user.keyboard('{Escape}')
  await user.click(screen.getByRole('button', { name: 'Sign in', exact: true }))
  const authDialog = screen.getByRole('dialog')
  expect(within(authDialog).getByText('Sign in to KeXu')).toBeTruthy()
  expect(within(authDialog).getByLabelText('Email')).toBeTruthy()
  expect(within(authDialog).getByLabelText('Password')).toBeTruthy()
  await user.keyboard('{Escape}')
  await user.click(screen.getByRole('button', { name: 'Settings', exact: true }))
  expect(screen.getByRole('heading', { level: 1, name: 'Workspace settings' })).toBeTruthy()
  expect(screen.getByText('Data and device boundaries')).toBeTruthy()
})

it('英文模式覆盖课程、周视图和同步日志', async () => {
  seedFixture()
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: '切换到英文' }))
  await user.click(screen.getByRole('button', { name: 'Courses', exact: true }))
  expect(screen.getByRole('heading', { level: 1, name: 'My courses' })).toBeTruthy()
  expect(screen.getAllByRole('button', { name: /View course assignments/ }).length).toBeGreaterThan(0)
  await user.click(screen.getByRole('button', { name: 'Assignments', exact: true }))
  await user.click(screen.getByRole('button', { name: 'Week view', exact: true }))
  expect(screen.getByRole('region', { name: 'Assignment week view' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Previous week' })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: 'Sync log', exact: true }))
  expect(screen.getByRole('heading', { level: 1, name: 'Sync & connections' })).toBeTruthy()
  expect(screen.getByText('No sync records yet')).toBeTruthy()
  expect(screen.getByText('Platform syncs: 0')).toBeTruthy()
})

it('语言偏好刷新后保留', async () => {
  seedFixture()
  const user = userEvent.setup()
  const view = render(<App />)
  await user.click(screen.getByRole('button', { name: '切换到英文' }))
  view.unmount()
  render(<App />)
  expect(screen.getByRole('heading', { level: 1, name: 'Learning overview' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Switch to Chinese' })).toBeTruthy()
})

it('无法读取语言偏好时回退中文', () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
  function Probe() {
    const { locale, t } = useI18n()
    return <span>{locale}:{t('总览')}</span>
  }
  render(<LocaleProvider><Probe /></LocaleProvider>)
  expect(screen.getByText('zh:总览')).toBeTruthy()
})
