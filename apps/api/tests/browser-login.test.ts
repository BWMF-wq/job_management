import 'reflect-metadata'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  BrowserLogin,
  isLoggedInUrl,
  sessionCookieHeader,
  type BrowserCookie,
  type LoginWindow,
} from '../src/platforms/browser-login'

// Synthetic cookie values only.
function fakeWindow() {
  const state = { url: 'about:blank', cookies: [] as BrowserCookie[], closed: false, closeCalls: 0, opened: '' }
  const window: LoginWindow = {
    async cookies() { return state.cookies },
    url() { return state.url },
    isClosed() { return state.closed },
    async close() { state.closed = true; state.closeCalls += 1 },
  }
  return { state, window }
}

function setup(now = { value: 1_000 }) {
  const fake = fakeWindow()
  const login = new BrowserLogin({
    launcher: async url => { fake.state.opened = url; return fake.window },
    now: () => now.value,
    ttlMs: 60_000,
  })
  return { login, fake, now }
}

test('isLoggedInUrl only accepts the platform itself, off its login and OAuth pages', () => {
  assert.equal(isLoggedInUrl('icourse163', 'https://www.icourse163.org/member/login.htm'), false)
  assert.equal(isLoggedInUrl('icourse163', 'https://www.icourse163.org/home.htm'), true)
  assert.equal(isLoggedInUrl('educoder', 'https://open.weixin.qq.com/connect/qrconnect?appid=x'), false)
  assert.equal(isLoggedInUrl('educoder', 'https://www.educoder.net/login'), false)
  assert.equal(isLoggedInUrl('educoder', 'https://www.educoder.net/'), true)
  assert.equal(isLoggedInUrl('educoder', 'not a url'), false)
})

test('sessionCookieHeader keeps only platform cookies and needs every required one', () => {
  const cookies: BrowserCookie[] = [
    { name: 'NTESSTUDYSI', value: 'csrf-fixture', domain: '.icourse163.org' },
    { name: 'other', value: 'x', domain: '.163.com' },
  ]
  assert.equal(sessionCookieHeader('icourse163', cookies), null)
  cookies.push({ name: 'STUDY_SESS', value: 'sess-fixture', domain: 'www.icourse163.org' })
  assert.equal(sessionCookieHeader('icourse163', cookies), 'NTESSTUDYSI=csrf-fixture; STUDY_SESS=sess-fixture')
})

test('window flow: waits on the OAuth page, then confirms once with the cookie and closes the window', async () => {
  const { login, fake } = setup()
  const { sessionId } = await login.start('u1', 'educoder')
  assert.equal(fake.state.opened, 'https://www.educoder.net/login')

  // An anonymous session cookie on the QR page must not count as logged in.
  fake.state.url = 'https://open.weixin.qq.com/connect/qrconnect'
  fake.state.cookies = [{ name: '_educoder_session', value: 'anon', domain: 'www.educoder.net' }]
  assert.equal((await login.poll('u1', sessionId)).state, 'waiting')

  fake.state.url = 'https://www.educoder.net/'
  fake.state.cookies = [
    { name: '_educoder_session', value: 'sess-fixture', domain: 'www.educoder.net' },
    { name: 'autologin_trustie', value: 'auto-fixture', domain: '.educoder.net' },
  ]
  const confirmed = await login.poll('u1', sessionId)
  assert.equal(confirmed.state, 'confirmed')
  assert.equal(confirmed.platform, 'educoder')
  assert.equal(confirmed.cookie, '_educoder_session=sess-fixture; autologin_trustie=auto-fixture')
  assert.equal(fake.state.closeCalls, 1)
  assert.equal((await login.poll('u1', sessionId)).state, 'expired')
})

test('sessions belong to their owner, closing the window cancels, and the TTL expires', async () => {
  const { login, fake, now } = setup()
  const first = await login.start('u1', 'icourse163')
  assert.equal((await login.poll('someone-else', first.sessionId)).state, 'expired')
  fake.state.closed = true
  const closed = await login.poll('u1', first.sessionId)
  assert.equal(closed.state, 'cancelled')

  fake.state.closed = false
  const second = await login.start('u1', 'icourse163')
  now.value += 61_000
  assert.equal((await login.poll('u1', second.sessionId)).state, 'expired')
  assert.equal(fake.state.closed, true)
})

test('a launch failure surfaces as an error and cancel closes an open window', async () => {
  const failing = new BrowserLogin({ launcher: async () => { throw new Error('没有找到本机的 Edge 或 Chrome，无法打开登录窗口') } })
  await assert.rejects(failing.start('u1', 'icourse163'), /Edge/)

  const { login, fake } = setup()
  const { sessionId } = await login.start('u1', 'icourse163')
  await login.cancel('u1', sessionId)
  assert.equal(fake.state.closed, true)
  assert.equal((await login.poll('u1', sessionId)).state, 'expired')
})

test('a guest cookie with the right name keeps waiting until the platform recognises the user', async () => {
  const fake = fakeWindow()
  let signedIn = false
  const checked: string[] = []
  const login = new BrowserLogin({
    launcher: async () => fake.window,
    verify: async (_platform, cookie) => { checked.push(cookie); return signedIn },
    now: () => 1_000,
    ttlMs: 60_000,
  })
  const { sessionId } = await login.start('u1', 'educoder')
  fake.state.url = 'https://www.educoder.net/'
  fake.state.cookies = [{ name: '_educoder_session', value: 'guest-fixture', domain: 'www.educoder.net' }]
  assert.equal((await login.poll('u1', sessionId)).state, 'waiting')
  assert.equal(fake.state.closed, false)
  assert.deepEqual(checked, ['_educoder_session=guest-fixture'])

  signedIn = true
  fake.state.cookies = [{ name: '_educoder_session', value: 'user-fixture', domain: 'www.educoder.net' }]
  const confirmed = await login.poll('u1', sessionId)
  assert.equal(confirmed.state, 'confirmed')
  assert.equal(confirmed.cookie, '_educoder_session=user-fixture')
  assert.equal(fake.state.closed, true)
})
