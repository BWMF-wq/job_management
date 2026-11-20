import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import App from '../src/App'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import postcss from 'postcss'
import tailwindcss from 'tailwindcss'
import tailwindConfig from '../tailwind.config.js'
import { createInitialWorkspace } from '../src/data/homeworks'
import { loadWorkspace, saveWorkspace, STORAGE_KEY } from '../src/features/homework/storage'

const workspaceCss = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8')
const compiledCss = (await postcss([tailwindcss(tailwindConfig)]).process(workspaceCss, { from: undefined })).css
const fixtureNow = Date.parse('2026-11-20T10:00:00Z')
function seedFixture() {
  vi.spyOn(Date, 'now').mockReturnValue(fixtureNow)
  saveWorkspace(localStorage, createInitialWorkspace(fixtureNow))
}

it('待处理统计钻取恰好5项，包含未知记录但没有已交及已批阅', async () => {
  seedFixture()
  const user = userEvent.setup()
  render(<App />)
  const metric = screen.getByRole('button', { name: '筛选待处理作业' })
  expect(metric.textContent).toContain('05')
  await user.click(metric)
  expect(screen.getAllByRole('button', { name: /^查看作业：/ })).toHaveLength(5)
  expect(screen.queryByRole('button', { name: '查看作业：实训 04：栈与队列实现' })).toBeNull()
  expect(screen.queryByRole('button', { name: '查看作业：单元测验 05：操作系统进程管理' })).toBeNull()
  expect(screen.getByRole('button', { name: '查看作业：章节练习：二叉树遍历' })).toBeTruthy()
  expect((screen.getByRole('combobox', { name: '筛选截止范围' }) as HTMLSelectElement).value).toBe('active')
})

it('节奏日柱钻取只显示当天3项待处理，不带入当天已交作业', async () => {
  seedFixture()
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: '查看2026-11-20的作业，3项待处理' }))
  expect(screen.getAllByRole('button', { name: /^查看作业：/ })).toHaveLength(3)
  expect(screen.queryByRole('button', { name: '查看作业：实训 04：栈与队列实现' })).toBeNull()
})

it.each(['添加作业', '查看作业', '查看作业：第 6 章：线性代数基础训练'])('键盘打开%s并Escape关闭后焦点回到触发按钮', async name => {
  seedFixture()
  const user = userEvent.setup()
  render(<App />)
  const opener = screen.getByRole('button', { name, exact: true })
  opener.focus()
  await user.keyboard('{Enter}')
  expect(screen.getByRole('dialog')).toBeTruthy()
  await user.keyboard('{Escape}')
  await waitFor(() => expect(document.activeElement).toBe(opener))
})

it('从空态添加并保存切页后，已移除的触发按钮回退到主标题焦点', async () => {
  saveWorkspace(localStorage, { ...createInitialWorkspace(), homeworks: [] })
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: '课程', exact: true }))
  const opener = screen.getByRole('button', { name: '添加第一项作业' })
  opener.focus()
  await user.keyboard('{Enter}')
  await user.type(screen.getByLabelText('作业标题'), '焦点回退任务')
  await user.type(screen.getByLabelText('所属课程'), '测试课程')
  await user.click(screen.getByRole('button', { name: '保存作业' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(opener.isConnected).toBe(false)
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: '作业清单' })))
})

it('等待存储锁时禁用保存，成功前不关闭、不显示虚假保存提示', async () => {
  seedFixture()
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: '添加作业', exact: true }))
  await user.type(screen.getByLabelText('作业标题'), '排队保存')
  await user.type(screen.getByLabelText('所属课程'), '测试课程')
  let release!: () => void
  const held = navigator.locks.request(STORAGE_KEY, () => new Promise<void>(resolve => { release = resolve }))
  await waitFor(() => expect(release).toBeTypeOf('function'))
  try {
    await user.click(screen.getByRole('button', { name: '保存作业' }))
    const dialog = screen.getByRole('dialog')
    expect((within(dialog).getByRole('button', { name: /保存/ }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByText('作业已保存在当前浏览器。')).toBeNull()
    expect(loadWorkspace(localStorage)?.homeworks).toHaveLength(7)
  } finally {
    await act(async () => { release(); await held })
  }
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(loadWorkspace(localStorage)?.homeworks).toHaveLength(8)
})

it('存储容量不足保留表单，不显示成功，也不出现未保存的任务', async () => {
  seedFixture()
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: '添加作业', exact: true }))
  await user.type(screen.getByLabelText('作业标题'), '未保存任务')
  await user.type(screen.getByLabelText('所属课程'), '测试课程')
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Full', 'QuotaExceededError') })
  await user.click(screen.getByRole('button', { name: '保存作业' }))
  expect(screen.getByRole('dialog')).toBeTruthy()
  expect(screen.getByText('作业未保存，请检查页面中的存储提示。')).toBeTruthy()
  expect(screen.queryByText('作业已保存在当前浏览器。')).toBeNull()
  expect(loadWorkspace(localStorage)?.homeworks).toHaveLength(7)
})

it('桌面侧栏允许纵向滚动，品牌、导航和底部不被挤压', () => {
  const { container } = render(<><style>{compiledCss}</style><App /></>)
  expect(getComputedStyle(container.querySelector('.workspace-sidebar')!).overflowY).toBe('auto')
  for (const selector of ['.brand', '.workspace-sidebar nav', '.sidebar-bottom']) {
    expect(getComputedStyle(container.querySelector(selector)!).flexShrink).toBe('0')
  }
})

it('任务必要信息使用可读字号和AA文本对比度，色值来自实际CSS计算样式', async () => {
  seedFixture()
  const { container } = render(<><style>{compiledCss}</style><App /></>)
  const sizePairs = [['.task-title', 14], ['.task-meta', 11], ['.task-deadline', 11], ['.status-pill', 10], ['.filter-line select', 11], ['.button', 12]] as const
  for (const [selector, minimum] of sizePairs) {
    expect(parseFloat(getComputedStyle(container.querySelector(selector)!).fontSize), selector).toBeGreaterThanOrEqual(minimum)
  }
  const luminance = (color: string) => {
    const channels = color.match(/[\d.]+/g)!.slice(0, 3).map(Number).map(value => {
      const channel = value / 255
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
    })
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
  }
  for (const [foreground, background] of [
    ['.task-meta', '.panel'], ['.task-deadline small', '.panel'], ['.source-label', '.panel'],
    ['.status-pending', '.status-pending'], ['.status-unknown', '.status-unknown'],
    ['.status-submitted', '.status-submitted'], ['.status-graded', '.status-graded'],
    ['.filter-line select', '.filter-line'], ['.data-notice', '.data-notice'],
    ['.panel-subtitle', '.panel'], ['.panel-footnote', '.panel'], ['.connection-state', '.connection-state'],
  ]) {
    const text = luminance(getComputedStyle(container.querySelector(foreground)!).color)
    const surface = luminance(getComputedStyle(container.querySelector(background)!).backgroundColor)
    expect((Math.max(text, surface) + 0.05) / (Math.min(text, surface) + 0.05), foreground).toBeGreaterThanOrEqual(4.5)
  }
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: '周视图', exact: true }))
  const weekDate = luminance(getComputedStyle(container.querySelector('.week-column header strong')!).color)
  const weekSurface = luminance(getComputedStyle(container.querySelector('.task-browser')!).backgroundColor)
  expect((weekSurface + 0.05) / (weekDate + 0.05), 'week date').toBeGreaterThanOrEqual(4.5)
  await user.click(screen.getByRole('button', { name: '查看作业', exact: true }))
  const detailDate = luminance(getComputedStyle(document.querySelector('.detail-deadline strong')!).color)
  const detailSurface = luminance(getComputedStyle(document.querySelector('.detail-deadline')!).backgroundColor)
  expect((detailSurface + 0.05) / (detailDate + 0.05), 'detail date').toBeGreaterThanOrEqual(4.5)
})

it('导航模块可用，课程可联动到作业；原有搜索和平台筛选保留', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: '课程', exact: true }))
  expect(screen.getByRole('heading', { name: '我的课程' })).toBeTruthy()
  await user.click(screen.getAllByRole('button', { name: /查看课程作业/ })[0])
  expect(screen.getByRole('heading', { name: '作业清单' })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '清除筛选' }))
  await user.type(screen.getByRole('searchbox', { name: '搜索作业或课程' }), '不存在的课程')
  expect(screen.getByText('没有找到匹配的作业')).toBeTruthy()
})

it('新增本地任务可查看详情、标记处理并在刷新后保留', async () => {
  const user = userEvent.setup()
  const view = render(<App />)
  await user.click(screen.getByRole('button', { name: '添加作业', exact: true }))
  const form = screen.getByRole('dialog')
  await user.type(within(form).getByLabelText('作业标题'), '回归测试任务')
  await user.type(within(form).getByLabelText('所属课程'), '测试课程')
  await user.click(within(form).getByRole('button', { name: '保存作业' }))
  await user.click(screen.getByRole('button', { name: '查看作业：回归测试任务' }))
  await user.click(screen.getByRole('button', { name: '标记为本地已处理' }))
  expect(within(screen.getByRole('dialog')).getByText('本地已处理')).toBeTruthy()
  view.unmount()
  render(<App />)
  await user.click(screen.getByRole('button', { name: '作业', exact: true }))
  await user.click(screen.getByRole('button', { name: '查看作业：回归测试任务' }))
  expect(within(screen.getByRole('dialog')).getByText('本地已处理')).toBeTruthy()
  expect(within(screen.getByRole('dialog')).getByText('待提交')).toBeTruthy()
})

it('设置开关持久化，并明确未接入真实邮件和平台', async () => {
  const user = userEvent.setup()
  const view = render(<App />)
  await user.click(screen.getByRole('button', { name: '设置', exact: true }))
  const toggle = screen.getByRole('switch', { name: '提前 24 小时' })
  expect(toggle.getAttribute('aria-checked')).toBe('true')
  await user.click(toggle)
  view.unmount()
  render(<App />)
  await user.click(screen.getByRole('button', { name: '设置', exact: true }))
  expect(screen.getByRole('switch', { name: '提前 24 小时' }).getAttribute('aria-checked')).toBe('false')
  expect(screen.getByText('邮件投递尚未接通')).toBeTruthy()
})

it('周视图可以切换周次，演示数据可以关闭但不会删除记录', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: '作业', exact: true }))
  await user.click(screen.getByRole('button', { name: '周视图', exact: true }))
  expect(screen.getByRole('region', { name: '作业周视图' })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '下一周' }))
  await user.click(screen.getByRole('button', { name: '本周' }))
  await user.click(screen.getByRole('button', { name: '设置', exact: true }))
  await user.click(screen.getByRole('switch', { name: '显示演示数据' }))
  await user.click(screen.getByRole('button', { name: '作业', exact: true }))
  expect(screen.getByText('还没有作业记录')).toBeTruthy()
})
