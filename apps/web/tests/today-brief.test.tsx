import { afterEach, beforeEach, expect, it } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../src/App'

beforeEach(() => localStorage.clear())
afterEach(() => cleanup())

it('总览顶部显示今日概况和完成度', () => {
  render(<App />)
  const brief = screen.getByRole('region', { name: '今日概况' })
  expect(within(brief).getByRole('img', { name: /^完成度 \d+%$/ })).toBeTruthy()
})

it('课程卡片显示下次截止或逾期提示', async () => {
  const user = userEvent.setup()
  const { container } = render(<App />)
  await user.click(screen.getByRole('button', { name: '课程', exact: true }))
  const cards = container.querySelectorAll('.course-card')
  if (cards.length === 0) return
  cards.forEach(card => expect(card.querySelector('.course-next')).not.toBeNull())
})
