import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import App from '../src/App'
import { createInitialWorkspace } from '../src/data/homeworks'
import { saveWorkspace, STORAGE_KEY } from '../src/features/homework/storage'

it('登录入口打开表单，关闭后恢复焦点且清除输入', async () => {
  const user = userEvent.setup()
  render(<App />)
  const opener = screen.getByRole('button', { name: '登录', exact: true })
  await user.click(opener)
  const dialog = screen.getByRole('dialog', { name: '登录课序' })
  await user.type(within(dialog).getByLabelText('邮箱'), 'student@example.com')
  await user.type(within(dialog).getByLabelText('密码', { exact: true }), 'example-password')
  await user.keyboard('{Escape}')
  await waitFor(() => expect(document.activeElement).toBe(opener))
  await user.click(opener)
  expect((screen.getByLabelText('邮箱') as HTMLInputElement).value).toBe('')
  expect((screen.getByLabelText('密码', { exact: true }) as HTMLInputElement).value).toBe('')
})

it('注册入口检查两次密码，模式切换不保留密码或错误', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: '注册', exact: true }))
  const dialog = screen.getByRole('dialog', { name: '注册课序' })
  await user.type(within(dialog).getByLabelText('邮箱'), 'student@example.com')
  await user.type(within(dialog).getByLabelText('密码', { exact: true }), 'example-password')
  await user.type(within(dialog).getByLabelText('确认密码'), 'different-password')
  await user.click(within(dialog).getByRole('button', { name: '注册', exact: true }))
  expect(within(dialog).getByRole('alert').textContent).toBe('两次输入的密码不一致。')
  await user.click(within(dialog).getByRole('button', { name: '去登录' }))
  expect(screen.getByRole('dialog', { name: '登录课序' })).toBeTruthy()
  expect(screen.queryByLabelText('确认密码')).toBeNull()
  expect(screen.queryByRole('alert')).toBeNull()
  expect((screen.getByLabelText('密码', { exact: true }) as HTMLInputElement).value).toBe('')
})

it.each(['登录', '注册'])('%s表单不发送或保存凭据，也不伪造认证成功', async mode => {
  saveWorkspace(localStorage, createInitialWorkspace())
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: mode, exact: true }))
  const dialog = screen.getByRole('dialog')
  const before = localStorage.getItem(STORAGE_KEY)
  const fetchSpy = vi.spyOn(globalThis, 'fetch')
  const xhrSpy = vi.spyOn(XMLHttpRequest.prototype, 'send')
  await user.type(within(dialog).getByLabelText('邮箱'), 'student@example.com')
  await user.type(within(dialog).getByLabelText('密码', { exact: true }), 'example-password')
  if (mode === '注册') await user.type(within(dialog).getByLabelText('确认密码'), 'example-password')
  await user.click(within(dialog).getByRole('button', { name: mode, exact: true }))
  expect(within(dialog).getByRole('alert').textContent).toBe(`账号服务尚未接通，暂时无法${mode}。`)
  expect(fetchSpy).not.toHaveBeenCalled()
  expect(xhrSpy).not.toHaveBeenCalled()
  expect(localStorage.getItem(STORAGE_KEY)).toBe(before)
  expect(localStorage.length).toBe(1)
  expect(sessionStorage.length).toBe(0)
  expect(screen.queryByText(/登录成功|注册成功|已登录/)).toBeNull()
})

it('邮箱与密码有原生必填校验，邮箱格式不正确不能提交', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: '登录', exact: true }))
  const email = screen.getByLabelText('邮箱') as HTMLInputElement
  const password = screen.getByLabelText('密码', { exact: true }) as HTMLInputElement
  expect(email.validity.valueMissing).toBe(true)
  expect(password.validity.valueMissing).toBe(true)
  await user.type(email, 'not-an-email')
  expect(email.validity.typeMismatch).toBe(true)
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '登录', exact: true }))
  expect(screen.queryByRole('alert')).toBeNull()
})
