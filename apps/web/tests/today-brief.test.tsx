import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../src/App'
import type { Homework, WorkspaceState } from '../src/features/homework/model'
import { saveWorkspace } from '../src/features/homework/storage'
import { formatDate, formatTime } from '../src/i18n/format'

beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('总览顶部显示今日概况和完成度', () => {
  render(<App />)
  const brief = screen.getByRole('region', { name: '今日概况' })
  expect(within(brief).getByRole('img', { name: /^完成度 \d+%$/ })).toBeTruthy()
})

// Fixed clock and fixed local records, so the course cards are fully determined.
const NOW = Date.parse('2026-11-20T10:00:00Z')
const at = (iso: string) => new Date(iso).toISOString()
function task(item: Pick<Homework, 'id' | 'course' | 'platform' | 'deadlineUtc' | 'status'> & Partial<Homework>): Homework {
  return { title: item.id, syncedAt: null, source: 'local', locallyCompleted: false, notes: '', ...item }
}
const NEXT_DEADLINE = at('2026-11-22T04:00:00Z')
const FIXTURE: WorkspaceState = {
  version: 1,
  showDemo: false,
  reminders: { h24: true, h3: true, h1: true },
  homeworks: [
    // 概率论: two upcoming deadlines; the card must show the nearer one.
    task({ id: 'p-2', course: '概率论', platform: 'icourse163', deadlineUtc: at('2026-11-28T04:00:00Z'), status: 'pending' }),
    task({ id: 'p-1', course: '概率论', platform: 'icourse163', deadlineUtc: NEXT_DEADLINE, status: 'pending' }),
    // 编译原理: one overdue task outranks its upcoming one and sorts the card first.
    task({ id: 'c-1', course: '编译原理', platform: 'chaoxing', deadlineUtc: at('2026-11-19T10:00:00Z'), status: 'pending' }),
    task({ id: 'c-2', course: '编译原理', platform: 'chaoxing', deadlineUtc: at('2026-11-25T10:00:00Z'), status: 'pending' }),
    // 体育: everything handled (submitted on the platform, or marked locally).
    task({ id: 'e-1', course: '体育', platform: 'educoder', deadlineUtc: at('2026-11-21T10:00:00Z'), status: 'submitted' }),
    task({ id: 'e-2', course: '体育', platform: 'educoder', deadlineUtc: null, status: 'pending', locallyCompleted: true }),
  ],
}

it('课程卡片按逾期、最近截止、已完成排序，并显示对应提示与进度', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW)
  saveWorkspace(localStorage, FIXTURE)
  const user = userEvent.setup()
  const { container } = render(<App />)
  await user.click(screen.getByRole('button', { name: '课程', exact: true }))

  const cards = [...container.querySelectorAll<HTMLElement>('.course-card')]
  expect(cards.map(card => card.querySelector('h2')?.textContent)).toEqual(['编译原理', '概率论', '体育'])
  expect(cards.map(card => card.dataset.platform)).toEqual(['chaoxing', 'icourse163', 'educoder'])

  const next = cards.map(card => card.querySelector<HTMLElement>('.course-next'))
  expect(next.every(Boolean)).toBe(true)
  expect(next[0]!.textContent).toBe('1 项已过截止')
  expect(next[0]!.dataset.tone).toBe('danger')
  expect(next[1]!.textContent).toBe(`下次截止 ${formatDate(NEXT_DEADLINE, 'zh')} ${formatTime(NEXT_DEADLINE)}`)
  expect(next[1]!.dataset.tone).toBeUndefined()
  expect(next[2]!.textContent).toBe('暂无待截止作业')

  const progress = cards.map(card => card.querySelector('.course-progress')?.textContent)
  expect(progress).toEqual(['2 项待处理0 / 2', '2 项待处理0 / 2', '0 项待处理2 / 2'])

  await user.click(within(cards[1]).getByRole('button', { name: '查看课程作业：概率论' }))
  expect(screen.getAllByText('p-1').length).toBeGreaterThan(0)
  expect(screen.queryByText('c-1')).toBeNull()
})
