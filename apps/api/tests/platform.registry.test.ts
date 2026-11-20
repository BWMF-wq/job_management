import 'reflect-metadata'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PlatformAdapter, PlatformConnectionContext } from '../src/platforms/platform.adapter'
import { PlatformRegistry } from '../src/platforms/platform.registry'

function createAdapter(context: PlatformConnectionContext): PlatformAdapter {
  return {
    code: context.platform,
    checkSession: async () => 'valid',
    fetchCourses: async () => [],
    fetchHomeworks: async () => [],
  }
}

test('create returns distinct clients for two users and repeated connections', () => {
  const registry = new PlatformRegistry()
  registry.register('chaoxing', createAdapter)
  const firstContext: PlatformConnectionContext = {
    userId: 'user-1', connectionId: 'connection-1', platform: 'chaoxing',
  }
  const first = registry.create(firstContext)
  const second = registry.create({
    userId: 'user-2', connectionId: 'connection-2', platform: 'chaoxing',
  })
  const repeated = registry.create(firstContext)

  assert.ok(first)
  assert.ok(second)
  assert.ok(repeated)
  assert.notStrictEqual(first, second)
  assert.notStrictEqual(first, repeated)
})

test('create passes each exact connection context to its platform factory', () => {
  const registry = new PlatformRegistry()
  const received: PlatformConnectionContext[] = []
  registry.register('chaoxing', (context) => {
    received.push(context)
    return createAdapter(context)
  })
  const first: PlatformConnectionContext = {
    userId: 'user-1', connectionId: 'connection-1', platform: 'chaoxing',
  }
  const second: PlatformConnectionContext = {
    userId: 'user-2', connectionId: 'connection-2', platform: 'chaoxing',
  }

  registry.create(first)
  registry.create(second)

  assert.deepEqual(received, [first, second])
  assert.strictEqual(received[0], first)
  assert.strictEqual(received[1], second)
})

test('create returns undefined for an unsupported platform without invoking other factories', () => {
  const registry = new PlatformRegistry()
  registry.register('chaoxing', () => {
    assert.fail('An unrelated platform factory must not be invoked')
  })

  assert.equal(registry.create({
    userId: 'user-1', connectionId: 'connection-1', platform: 'educoder',
  }), undefined)
})

test('duplicate registration is rejected without replacing the original factory', async () => {
  const registry = new PlatformRegistry()
  registry.register('chaoxing', createAdapter)

  assert.throws(() => registry.register('chaoxing', () => {
    assert.fail('The replacement factory must not be used')
  }), /already registered/i)
  const adapter = registry.create({
    userId: 'user-1', connectionId: 'connection-1', platform: 'chaoxing',
  })
  assert.equal(await adapter?.checkSession(), 'valid')
})

for (const platform of ['chaoxing', 'educoder'] as const) {
  for (const field of ['userId', 'connectionId'] as const) {
    for (const value of ['', ' \t\n']) {
      test(`create rejects blank ${field} for ${platform}: ${JSON.stringify(value)}`, () => {
        const registry = new PlatformRegistry()
        registry.register('chaoxing', () => {
          assert.fail('Invalid contexts must be rejected before invoking factories')
        })

        assert.throws(() => registry.create({
          userId: 'user-1',
          connectionId: 'connection-1',
          platform,
          [field]: value,
        }), new RegExp(field))
      })
    }
  }
}

test('supportedPlatforms lists registrations without creating clients and returns a snapshot', () => {
  const registry = new PlatformRegistry()
  assert.deepEqual(registry.supportedPlatforms(), [])
  registry.register('chaoxing', () => {
    assert.fail('Listing support must not create a client without context')
  })
  const platforms: readonly string[] = registry.supportedPlatforms()
  registry.register('educoder', createAdapter)

  assert.deepEqual(platforms, ['chaoxing'])
  assert.deepEqual(registry.supportedPlatforms(), ['chaoxing', 'educoder'])
})
