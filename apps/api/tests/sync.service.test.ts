import 'reflect-metadata'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { SessionState } from '@deadline/contracts'
import type { PlatformConnectionContext } from '../src/platforms/platform.adapter'
import { PlatformRegistry } from '../src/platforms/platform.registry'
import { SyncService } from '../src/sync/sync.service'

test('checkConnection isolates users and connections while returning their session states', async () => {
  const registry = new PlatformRegistry()
  const received: PlatformConnectionContext[] = []
  registry.register('chaoxing', (context) => {
    received.push(context)
    let checked = false
    const state: SessionState = context.userId === 'user-1'
      ? context.connectionId === 'connection-1' ? 'valid' : 'captcha'
      : 'expired'
    return {
      code: context.platform,
      checkSession: async () => {
        assert.equal(checked, false, 'A session client must not be reused')
        checked = true
        return state
      },
      fetchCourses: async () => assert.fail('A session check must not fetch courses'),
      fetchHomeworks: async () => assert.fail('A session check must not fetch homework'),
    }
  })
  const sync = new SyncService(registry)
  const first: PlatformConnectionContext = {
    userId: 'user-1', connectionId: 'connection-1', platform: 'chaoxing',
  }
  const second: PlatformConnectionContext = {
    userId: 'user-2', connectionId: 'connection-2', platform: 'chaoxing',
  }
  const third: PlatformConnectionContext = {
    userId: 'user-1', connectionId: 'connection-3', platform: 'chaoxing',
  }

  assert.deepEqual(await Promise.all([
    sync.checkConnection(first),
    sync.checkConnection(second),
    sync.checkConnection(third),
  ]), ['valid', 'expired', 'captcha'])
  assert.equal(await sync.checkConnection(first), 'valid')
  assert.deepEqual(received, [first, second, third, first])
})

test('checkConnection returns unknown for unsupported platforms', async () => {
  const registry = new PlatformRegistry()
  registry.register('chaoxing', () => {
    assert.fail('Unsupported platforms must not use another platform factory')
  })
  const sync = new SyncService(registry)

  assert.equal(await sync.checkConnection({
    userId: 'user-1', connectionId: 'connection-1', platform: 'educoder',
  }), 'unknown')
})

test('checkConnection rejects blank connection IDs at the registry boundary', async () => {
  const sync = new SyncService(new PlatformRegistry())

  await assert.rejects(sync.checkConnection({
    userId: 'user-1', connectionId: '  ', platform: 'chaoxing',
  }), /connectionId/)
})

test('fetchConnection skips platforms without an adapter and never invents data', async () => {
  const sync = new SyncService(new PlatformRegistry())
  assert.equal(sync.supports('chaoxing'), false)

  const result = await sync.fetchConnection({
    userId: 'user-1', connectionId: 'connection-1', platform: 'chaoxing', credential: 'secret',
  })
  assert.equal(result.status, 'skipped')
  assert.equal(result.sessionStatus, null)
  assert.deepEqual(result.homeworks, [])
  assert.match(result.error ?? '', /尚未接入/)
})

test('fetchConnection stops at an invalid session and reports platform errors as failures', async () => {
  const registry = new PlatformRegistry()
  let state: SessionState = 'captcha'
  registry.register('chaoxing', (context) => ({
    code: context.platform,
    checkSession: async () => state,
    fetchCourses: async () => {
      if (state !== 'valid') assert.fail('An invalid session must not fetch courses')
      throw new Error('network down')
    },
    fetchHomeworks: async () => [],
  }))
  const sync = new SyncService(registry)
  const context: PlatformConnectionContext = {
    userId: 'user-1', connectionId: 'connection-1', platform: 'chaoxing',
  }

  const blocked = await sync.fetchConnection(context)
  assert.equal(blocked.status, 'failed')
  assert.equal(blocked.sessionStatus, 'captcha')
  assert.match(blocked.error ?? '', /captcha/)

  state = 'valid'
  const broken = await sync.fetchConnection(context)
  assert.equal(broken.status, 'failed')
  assert.equal(broken.sessionStatus, 'valid')
  assert.match(broken.error ?? '', /network down/)
  assert.deepEqual(broken.homeworks, [])
})
