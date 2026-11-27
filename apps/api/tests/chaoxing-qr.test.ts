import 'reflect-metadata'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ChaoxingQrLogin, mapAuthStatus, parseQrPage, type QrHttp } from '../src/platforms/chaoxing/qr-login'

// Synthetic login page fragment shaped like passport2.chaoxing.com/login (no real values).
const PAGE = '<input type="hidden" value="uuid-1" id="uuid"/><input type="hidden" value="enc-1" id="enc"/>'

function fakeHttp(statuses: unknown[], page = PAGE) {
  const posts: Array<{ url: string; form: Record<string, string> }> = []
  const http: QrHttp = {
    async getText() { return page },
    async getImage() { return { contentType: 'image/jpeg', data: Buffer.from([1, 2, 3]) } },
    async postForm(url, form) {
      posts.push({ url, form })
      return JSON.stringify(statuses.shift() ?? { status: false, type: '3', mes: '未登录' })
    },
    async cookieHeader() { return 'UID=1; _d=fixture' },
  }
  return { http, posts }
}

test('parseQrPage reads the uuid and enc hidden inputs', () => {
  assert.deepEqual(parseQrPage(PAGE), { uuid: 'uuid-1', enc: 'enc-1' })
  assert.equal(parseQrPage('<input id="uuid" value="x"/>'), null)
})

test('mapAuthStatus mirrors the official login page script', () => {
  assert.deepEqual(mapAuthStatus({ status: true }), { state: 'confirmed' })
  assert.deepEqual(mapAuthStatus({ status: false, type: '4', nickname: '小明' }), { state: 'scanned', nickname: '小明' })
  assert.equal(mapAuthStatus({ status: false, type: '6' }).state, 'cancelled')
  assert.equal(mapAuthStatus({ status: false, type: '2' }).state, 'expired')
  assert.equal(mapAuthStatus({ status: false, type: '3' }).state, 'waiting')
  assert.equal(mapAuthStatus(null).state, 'waiting')
})

test('QR flow: waiting → scanned → confirmed hands the cookie to the owner exactly once', async () => {
  const { http, posts } = fakeHttp([
    { status: false, type: '3' },
    { status: false, type: '4', nickname: '小明' },
    { status: true },
  ])
  const qr = new ChaoxingQrLogin({ httpFactory: () => http, now: () => 1_000 })
  const started = await qr.start('u1')
  assert.match(started.image, /^data:image\/jpeg;base64,/)

  assert.deepEqual(await qr.poll('u2', started.sessionId), { state: 'expired' }, 'another user cannot poll it')
  assert.equal(posts.length, 0)

  assert.equal((await qr.poll('u1', started.sessionId)).state, 'waiting')
  assert.deepEqual(await qr.poll('u1', started.sessionId), { state: 'scanned', nickname: '小明' })
  assert.deepEqual(await qr.poll('u1', started.sessionId), { state: 'confirmed', cookie: 'UID=1; _d=fixture' })
  assert.deepEqual(await qr.poll('u1', started.sessionId), { state: 'expired' }, 'session is consumed')

  assert.ok(posts.every(post => post.url.endsWith('/getauthstatus/v2')))
  assert.deepEqual(posts[0].form, { enc: 'enc-1', uuid: 'uuid-1', doubleFactorLogin: '0', forbidotherlogin: '0' })
})

test('QR flow: an old session expires locally without calling the platform', async () => {
  const { http, posts } = fakeHttp([])
  let now = 0
  const qr = new ChaoxingQrLogin({ httpFactory: () => http, now: () => now })
  const started = await qr.start('u1')
  now += 6 * 60_000
  assert.equal((await qr.poll('u1', started.sessionId)).state, 'expired')
  assert.equal(posts.length, 0)
})

test('QR flow: a changed login page fails clearly instead of showing a broken code', async () => {
  const { http } = fakeHttp([], '<html>改版了</html>')
  const qr = new ChaoxingQrLogin({ httpFactory: () => http })
  await assert.rejects(qr.start('u1'), /登录页结构已变化/)
})
