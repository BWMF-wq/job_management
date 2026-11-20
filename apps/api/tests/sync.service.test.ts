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

test('scheduled runOnce is a safe no-op without configured connections', async () => {
  const registry = new PlatformRegistry()
  const sync = new SyncService(registry)
  assert.equal(await sync.runOnce(), undefined)

  registry.register('chaoxing', () => {
    assert.fail('Scheduled runs must not invent a connection context')
  })
  assert.equal(await sync.runOnce(), undefined)
})
