import { expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { createElement, StrictMode } from 'react'
import { useWorkspace } from '../src/features/homework/use-workspace'
import type { Homework } from '../src/features/homework/model'
import { loadWorkspace, saveWorkspace, STORAGE_KEY } from '../src/features/homework/storage'
import { createInitialWorkspace } from '../src/data/homeworks'

it('保存并重新加载作业、处理标记与提醒偏好，演示截止不会随刷新漂移', () => {
  const state = createInitialWorkspace(Date.parse('2026-11-20T10:00:00Z'))
  state.homeworks[0].locallyCompleted = true
  state.reminders.h24 = false
  state.showDemo = false
  saveWorkspace(localStorage, state)
  expect(loadWorkspace(localStorage)).toEqual(state)
  expect(loadWorkspace(localStorage)?.homeworks[0].deadlineUtc).toBe(state.homeworks[0].deadlineUtc)
})

const localItem = (id: string): Homework => ({
  id, title: id, course: '测试课程', platform: 'chaoxing', deadlineUtc: null,
  status: 'pending', source: 'local', locallyCompleted: false, notes: '', syncedAt: null,
})
const seedEmpty = () => saveWorkspace(localStorage, { ...createInitialWorkspace(), homeworks: [] })
const settleLocks = () => act(async () => { await navigator.locks.request(STORAGE_KEY, () => {}) })

it('两个旧快照依次添加及修改偏好不会删除另一个标签页的记录', async () => {
  seedEmpty()
  const first = renderHook(useWorkspace)
  const second = renderHook(useWorkspace)
  await settleLocks()
  await act(async () => { expect(await first.result.current.addHomework(localItem('first'))).toBe(true) })
  await act(async () => { expect(await second.result.current.addHomework(localItem('second'))).toBe(true) })
  expect(loadWorkspace(localStorage)?.homeworks.map(item => item.id)).toEqual(['first', 'second'])
  await act(async () => { await first.result.current.setReminder('h24', false) })
  await act(async () => { await second.result.current.setShowDemo(false) })
  expect(loadWorkspace(localStorage)).toMatchObject({
    homeworks: [{ id: 'first' }, { id: 'second' }], reminders: { h24: false }, showDemo: false,
  })
})

it('重叠添加、偏好和处理操作在锁内读取最新数据', async () => {
  seedEmpty()
  const first = renderHook(useWorkspace)
  const second = renderHook(useWorkspace)
  await settleLocks()
  await act(async () => {
    const results = await Promise.all([
      first.result.current.addHomework(localItem('first')),
      second.result.current.addHomework(localItem('second')),
      first.result.current.setReminder('h3', false),
      second.result.current.toggleHandled('first'),
    ])
    expect(results).toEqual([true, true, true, true])
  })
  expect(loadWorkspace(localStorage)).toMatchObject({
    homeworks: [{ id: 'first', locallyCompleted: true }, { id: 'second' }], reminders: { h3: false },
  })
})

it('初始化等待同一把锁，读取期间另一标签页的新增不被演示种子覆盖', async () => {
  let release!: () => void
  const held = navigator.locks.request(STORAGE_KEY, () => new Promise<void>(resolve => { release = resolve }))
  await waitFor(() => expect(release).toBeTypeOf('function'))
  const hook = renderHook(useWorkspace, { wrapper: ({ children }) => createElement(StrictMode, null, children) })
  const beforeRelease = localStorage.getItem(STORAGE_KEY)
  saveWorkspace(localStorage, { ...createInitialWorkspace(), homeworks: [localItem('external')] })
  await act(async () => { release(); await held })
  await settleLocks()
  expect(beforeRelease).toBeNull()
  expect(hook.result.current.state.homeworks.map(item => item.id)).toEqual(['external'])
  expect(loadWorkspace(localStorage)?.homeworks.map(item => item.id)).toEqual(['external'])
})

it('演示种子只初始化一次，重新挂载不漂移截止时间', async () => {
  const first = renderHook(useWorkspace)
  await settleLocks()
  const stored = localStorage.getItem(STORAGE_KEY)
  expect(loadWorkspace(localStorage)?.homeworks).toHaveLength(7)
  first.unmount()
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2030-01-01T00:00:00Z'))
  renderHook(useWorkspace)
  await settleLocks()
  expect(localStorage.getItem(STORAGE_KEY)).toBe(stored)
})

it('storage事件使用最新持久化状态，外部清空后不复活旧记录', async () => {
  seedEmpty()
  const hook = renderHook(useWorkspace)
  await settleLocks()
  const external = { ...createInitialWorkspace(), homeworks: [localItem('external')], showDemo: false }
  saveWorkspace(localStorage, external)
  act(() => window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY, newValue: 'stale event value', storageArea: localStorage })))
  await waitFor(() => expect(hook.result.current.state).toEqual(external))
  localStorage.clear()
  act(() => window.dispatchEvent(new StorageEvent('storage', { key: null, storageArea: localStorage })))
  await waitFor(() => expect(hook.result.current.state.homeworks).toEqual([]))
  expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
  await act(async () => { await hook.result.current.addHomework(localItem('after-clear')) })
  expect(loadWorkspace(localStorage)?.homeworks.map(item => item.id)).toEqual(['after-clear'])
})

it.each(['{broken', JSON.stringify({ version: 999 })])('外部坏数据不能被旧快照修改覆盖：%s', async raw => {
  seedEmpty()
  const hook = renderHook(useWorkspace)
  await settleLocks()
  localStorage.setItem(STORAGE_KEY, raw)
  await act(async () => { expect(await hook.result.current.addHomework(localItem('lost'))).toBe(false) })
  expect(localStorage.getItem(STORAGE_KEY)).toBe(raw)
  expect(hook.result.current.error).toMatch(/读取|原数据/)
  expect(hook.result.current.state.homeworks).toEqual([])
})

it('无Web Locks时拒绝初始化和修改，提供可操作的错误', async () => {
  Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined })
  const hook = renderHook(useWorkspace)
  await act(async () => { expect(await hook.result.current.addHomework(localItem('lost'))).toBe(false) })
  expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
  expect(hook.result.current.error).toMatch(/Web Locks/)
  expect(hook.result.current.error).toMatch(/HTTPS|localhost/)
})

it('容量不足时报告失败且不更新内存记录', async () => {
  seedEmpty()
  const hook = renderHook(useWorkspace)
  await settleLocks()
  const stored = localStorage.getItem(STORAGE_KEY)
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Full', 'QuotaExceededError') })
  await act(async () => { expect(await hook.result.current.addHomework(localItem('lost'))).toBe(false) })
  expect(localStorage.getItem(STORAGE_KEY)).toBe(stored)
  expect(hook.result.current.state.homeworks).toEqual([])
  expect(hook.result.current.error).toMatch(/保存失败/)
})

it('空存储返回null；坏数据报错且不覆盖原始内容', () => {
  expect(loadWorkspace(localStorage)).toBeNull()
  localStorage.setItem(STORAGE_KEY, '{broken')
  expect(() => loadWorkspace(localStorage)).toThrow()
  expect(localStorage.getItem(STORAGE_KEY)).toBe('{broken')
})

it('持久化边界拒绝未知版本和无效日期', () => {
  const state = createInitialWorkspace()
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, version: 999 }))
  expect(() => loadWorkspace(localStorage)).toThrow()
  state.homeworks[0].deadlineUtc = 'invalid'
  expect(() => saveWorkspace(localStorage, state)).toThrow()
})
