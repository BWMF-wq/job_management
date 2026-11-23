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

it('总览使用清晰标题和宽作业布局，不再输出装饰英文与大幅插画', () => {
  const { container } = render(<App />)
  expect(screen.getByRole('heading', { level: 1, name: '学习总览' })).toBeTruthy()
  expect(container.querySelector('.dashboard-grid > .task-browser')).not.toBeNull()
  expect(container.querySelector('.focus-art')).toBeNull()
  expect(container.querySelector('.eyebrow')).toBeNull()
  expect(container.querySelector('.sidebar-note')).toBeNull()
})

it('正文用 DM Sans、标题与数字用 Space Grotesk，中文回退系统字体，字体内联并附许可证', () => {
  const { container } = render(<><style>{compiledCss}</style><App /></>)
  const family = getComputedStyle(document.body).fontFamily
  expect(family).toMatch(/^['"]?DM Sans/)
  expect(family).toContain('PingFang SC')
  expect(family).toContain('Microsoft YaHei')
  for (const selector of ['.page-intro h1', '.panel-heading h2', '.metric > strong']) {
    const display = getComputedStyle(container.querySelector(selector)!).fontFamily
    expect(display, selector).toMatch(/^['"]?Space Grotesk/)
    expect(display, selector).toContain('PingFang SC')
  }
  const fontFaces: string[] = []
  postcss.parse(workspaceCss).walkAtRules('font-face', rule => { fontFaces.push(rule.toString()) })
  expect(fontFaces.join('\n')).toContain("url('./assets/dm-sans-latin.woff2?inline')")
  expect(fontFaces.join('\n')).toContain("url('./assets/space-grotesk-latin.woff2?inline')")
  for (const file of ['dm-sans-latin.woff2', 'space-grotesk-latin.woff2']) {
    expect(readFileSync(resolve(process.cwd(), 'src/assets', file)).subarray(0, 4).toString(), file).toBe('wOF2')
  }
  const license = readFileSync(resolve(process.cwd(), 'public/space-grotesk.LICENSE.txt'), 'utf8')
  expect(license).toContain('Space Grotesk')
  expect(license).toContain('SIL OPEN FONT LICENSE')
  expect(readFileSync(resolve(process.cwd(), 'scripts/inline-vite.mjs'), 'utf8')).toContain('space-grotesk.LICENSE.txt')
})

it('冷调青紫样式保留侧栏、顶栏和作业区的布局规格', () => {
  const { container } = render(<><style>{compiledCss}</style><App /></>)
  const style = (selector: string) => getComputedStyle(container.querySelector(selector)!)
  expect(getComputedStyle(document.body).backgroundColor).toBe('rgb(250, 248, 255)')
  expect(style('.button-primary').backgroundColor).toBe('rgb(19, 27, 46)')
  expect(style('.button-primary').color).toBe('rgb(255, 255, 255)')
  expect(style('.focus-card').backgroundColor).toBe('rgb(255, 243, 240)')
  expect(style('.metric-label svg').color).toBe('rgb(81, 91, 110)')
  expect(style('.workspace-topbar').getPropertyValue('backdrop-filter')).toContain('blur')
  expect(style('.workspace-sidebar').getPropertyValue('backdrop-filter')).toContain('blur')
  expect(style('.workspace-sidebar').width).toBe('220px')
  expect(style('.workspace-main').marginLeft).toBe('220px')
  expect(style('.workspace-topbar').height).toBe('56px')
  expect(style('.metrics').gridTemplateColumns).toBe('repeat(4, minmax(0px, 1fr))')
  expect(style('.task-row').gridTemplateColumns).toBe('20px minmax(0px, 1fr) 180px 114px')
  expect(style('.dashboard-grid').gap).toBe('16px')
})

it('品牌渐变只用于页面标题、品牌图标、导航指示条和弹窗顶部细线', () => {
  const users: string[] = []
  const definitions: string[] = []
  postcss.parse(workspaceCss).walkDecls(decl => {
    if (decl.prop === '--brand-gradient') definitions.push(decl.value)
    if (decl.value.includes('var(--brand-gradient)')) users.push((decl.parent as { selector?: string }).selector ?? '')
  })
  expect(definitions).toEqual(['linear-gradient(90deg, #00677f, #7d2dce)'])
  expect(users.sort()).toEqual([
    '.brand-symbol',
    '.nav-item.active::before',
    '.page-intro h1',
    '.workspace-dialog::before, .homework-details::before',
  ])
})

it('弹窗使用玻璃卡片与模糊遮罩，登录弹窗仍如实提示账号服务未接通', async () => {
  const user = userEvent.setup()
  render(<><style>{compiledCss}</style><App /></>)
  await user.click(screen.getByRole('button', { name: '登录' }))
  const dialog = screen.getByRole('dialog')
  const overlay = document.querySelector('.workspace-overlay')
  expect(overlay).not.toBeNull()
  expect(getComputedStyle(overlay!).getPropertyValue('backdrop-filter')).toContain('blur')
  expect(getComputedStyle(overlay!).backgroundColor).toBe('rgba(19, 27, 46, 0.4)')
  const card = getComputedStyle(dialog)
  expect(card.backgroundColor).toBe('rgba(255, 255, 255, 0.92)')
  expect(card.getPropertyValue('backdrop-filter')).toContain('blur')
  expect(card.borderRadius).toBe('16px')
  expect(within(dialog).getByText('账号服务尚未接通，表单不会发送或保存账号信息。')).toBeTruthy()
})

it('作业详情抽屉与弹窗共用玻璃质感', async () => {
  seedFixture()
  const user = userEvent.setup()
  render(<><style>{compiledCss}</style><App /></>)
  await user.click(screen.getByRole('button', { name: '查看作业：第 6 章：线性代数基础训练' }))
  const sheet = getComputedStyle(screen.getByRole('dialog'))
  expect(sheet.backgroundColor).toBe('rgba(255, 255, 255, 0.92)')
  expect(sheet.getPropertyValue('backdrop-filter')).toContain('blur')
  expect(document.querySelector('.workspace-overlay')).not.toBeNull()
})

it('页面进场动效只在未要求减少动态效果时启用', () => {
  const root = postcss.parse(workspaceCss)
  const keyframes: string[] = []
  root.walkAtRules('keyframes', rule => { keyframes.push(rule.params) })
  expect(keyframes).toContain('page-rise')
  const scopes: string[] = []
  root.walkDecls('animation', decl => {
    const scope = decl.parent?.parent as { type?: string; params?: string } | undefined
    scopes.push(scope?.type === 'atrule' ? scope.params ?? '' : '')
  })
  expect(scopes.length).toBeGreaterThan(0)
  expect(scopes.every(params => params === '(prefers-reduced-motion: no-preference)')).toBe(true)
})

it('作业分组默认展开且可独立折叠，不收起其他分组', async () => {
  seedFixture()
  const user = userEvent.setup()
  render(<App />)
  const reviewGroup = screen.getByRole('region', { name: '需要回看' })
  const todayGroup = screen.getByRole('region', { name: '今天截止' })
  const reviewToggle = within(reviewGroup).getByRole('button', { name: '需要回看' })
  const todayToggle = within(todayGroup).getByRole('button', { name: '今天截止' })
  const reviewContent = document.getElementById(reviewToggle.getAttribute('aria-controls') ?? '')
  const todayContent = document.getElementById(todayToggle.getAttribute('aria-controls') ?? '')
  expect(reviewContent).not.toBeNull()
  expect(todayContent).not.toBeNull()
  expect(reviewToggle.getAttribute('aria-expanded')).toBe('true')
  expect(todayToggle.getAttribute('aria-expanded')).toBe('true')
  await user.click(reviewToggle)
  expect(reviewToggle.getAttribute('aria-expanded')).toBe('false')
  expect(reviewContent!.hasAttribute('hidden')).toBe(true)
  expect(todayToggle.getAttribute('aria-expanded')).toBe('true')
  expect(todayContent!.hasAttribute('hidden')).toBe(false)
  await user.click(reviewToggle)
  expect(reviewToggle.getAttribute('aria-expanded')).toBe('true')
  expect(reviewContent!.hasAttribute('hidden')).toBe(false)
})

it('列表任务使用完整边框明确划分每项记录', () => {
  seedFixture()
  const { container } = render(<><style>{compiledCss}</style><App /></>)
  const row = getComputedStyle(container.querySelector('.task-row')!)
  for (const side of ['borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth'] as const) {
    expect(row[side]).toBe('1px')
  }
  expect(row.borderTopStyle).toBe('solid')
  expect(row.borderTopColor).toBe('rgb(226, 229, 241)')
  expect(row.borderRadius).toBe('10px')
})

it('近期截止卡使用红色高光且关键文字保持可读', () => {
  seedFixture()
  const { container } = render(<><style>{compiledCss}</style><App /></>)
  const focus = getComputedStyle(container.querySelector('.focus-card')!)
  expect(focus.backgroundColor).toBe('rgb(255, 243, 240)')
  expect(focus.borderTopColor).toBe('rgb(227, 180, 171)')
  expect(getComputedStyle(container.querySelector('.focus-label')!).color).toBe('rgb(138, 47, 37)')
  expect(getComputedStyle(container.querySelector('.focus-deadline > span')!).color).toBe('rgb(138, 47, 37)')
})

it('设置页盾牌图标使用独立绿色高光，不改变提示卡', async () => {
  seedFixture()
  const user = userEvent.setup()
  const { container } = render(<><style>{compiledCss}</style><App /></>)
  await user.click(screen.getByRole('button', { name: '设置', exact: true }))
  const mark = container.querySelector('.privacy-mark')
  expect(mark).not.toBeNull()
  const markStyle = getComputedStyle(mark!)
  expect(markStyle.backgroundColor).toBe('rgb(234, 244, 236)')
  expect(markStyle.borderTopColor).toBe('rgb(184, 214, 191)')
  expect(getComputedStyle(mark!.querySelector('svg')!).color).toBe('rgb(47, 107, 70)')
  expect(getComputedStyle(container.querySelector('.privacy-note')!).backgroundColor).toBe('rgb(250, 248, 255)')
})

it('待处理统计钻取恰好5项，包含未知记录但没有已交及已批阅', async () => {
  seedFixture()
  const user = userEvent.setup()
  render(<App />)
  const metric = screen.getByRole('button', { name: '筛选待处理作业' })
  expect(metric.querySelector('strong')?.textContent).toBe('5')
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
  const sizePairs = [['.task-title', 14], ['.task-meta', 14], ['.task-deadline', 14], ['.status-pill', 14], ['.filter-line select', 14], ['.button', 14]] as const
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
    ['.panel-footnote', '.panel'], ['.connection-state', '.connection-state'],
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
