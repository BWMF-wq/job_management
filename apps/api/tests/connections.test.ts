import 'reflect-metadata'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { SessionState } from '@deadline/contracts'
import type { PlatformAdapter, PlatformConnectionContext } from '../src/platforms/platform.adapter'
import { PlatformRegistry } from '../src/platforms/platform.registry'
import { SyncService } from '../src/sync/sync.service'
import { ConnectionsService } from '../src/connections/connections.service'
import { SyncJobsService } from '../src/sync-jobs/sync-jobs.service'

const { NotFoundException } = require('@nestjs/common')

/* eslint-disable @typescript-eslint/no-explicit-any */
function mockPrisma() {
  const connections: any[] = []
  const jobs: any[] = []
  const homeworks: any[] = []
  let counter = 0
  const matches = (row: any, where: any = {}) =>
    Object.entries(where).every(([key, value]) => row[key] === value)
  return {
    prisma: {
      platformConnection: {
        findMany: async ({ where }: any = {}) => connections.filter(c => matches(c, where)),
        findFirst: async ({ where }: any) => connections.find(c => matches(c, where)) ?? null,
        create: async ({ data }: any) => {
          const connection = {
            id: `conn-${++counter}`,
            userId: data.userId,
            platform: data.platform,
            encryptedCredential: data.encryptedCredential ?? null,
            sessionStatus: data.sessionStatus ?? 'unknown',
            lastSyncedAt: null,
            createdAt: new Date(),
          }
          connections.push(connection)
          return connection
        },
        update: async ({ where, data }: any) => {
          const connection = connections.find(c => c.id === where.id)
          Object.assign(connection, data)
          return connection
        },
        deleteMany: async ({ where }: any) => {
          const index = connections.findIndex(c => matches(c, where))
          if (index >= 0) connections.splice(index, 1)
          return { count: index >= 0 ? 1 : 0 }
        },
      },
      syncJob: {
        findMany: async ({ where }: any) => jobs.filter(j => matches(j, where)).slice().reverse(),
        create: async ({ data }: any) => {
          const job = { id: `job-${++counter}`, ...data, startedAt: new Date(), finishedAt: null, error: null }
          jobs.push(job)
          return job
        },
        update: async ({ where, data }: any) => {
          const job = jobs.find(j => j.id === where.id)
          Object.assign(job, data)
          return job
        },
      },
      homework: {
        upsert: async ({ where, create, update }: any) => {
          const existing = homeworks.find(h => matches(h, where.userId_platform_externalId))
          if (existing) {
            const { version, ...rest } = update
            Object.assign(existing, rest)
            existing.version += version?.increment ?? 0
            return existing
          }
          const row = { id: `hw-${++counter}`, version: 1, ...create }
          homeworks.push(row)
          return row
        },
      },
    } as never,
    connections,
    jobs,
    homeworks,
  }
}

function fakeAdapter(context: PlatformConnectionContext, overrides: Partial<PlatformAdapter> = {}): PlatformAdapter {
  return {
    code: context.platform,
    checkSession: async () => 'valid' as SessionState,
    fetchCourses: async () => [{ externalId: 'course-1', name: '线性代数' }],
    fetchHomeworks: async () => [
      { externalId: 'hw-a', title: '第 1 章作业', deadlineUtc: new Date('2026-12-01T15:59:00Z'), status: 'pending' },
      { externalId: 'hw-b', title: '第 2 章作业' },
    ],
    ...overrides,
  }
}

function setup(registry = new PlatformRegistry()) {
  const mock = mockPrisma()
  const sync = new SyncService(registry)
  return {
    ...mock,
    connections: new ConnectionsService(mock.prisma, sync),
    jobsService: new SyncJobsService(mock.prisma, sync),
    stored: mock.connections,
  }
}

test('connection CRUD is user-isolated and never exposes the credential', async () => {
  const { connections: service, stored } = setup()

  const created = await service.create('user-1', 'chaoxing', 'super-secret-credential')
  assert.equal(created.platform, 'chaoxing')
  assert.equal(created.sessionStatus, 'unknown')
  assert.ok(!JSON.stringify(created).includes('super-secret-credential'))
  assert.notEqual(stored[0].encryptedCredential, 'super-secret-credential')

  await service.create('user-2', 'educoder', 'other-secret')
  assert.equal((await service.list('user-1')).length, 1)
  assert.equal((await service.list('user-2')).length, 1)

  const other = await service.create('user-2', 'chaoxing', 'x')
  await assert.rejects(
    service.remove('user-1', other.id),
    (error: unknown) => error instanceof NotFoundException,
  )
  assert.equal(stored.length, 3)

  await service.remove('user-1', created.id)
  assert.equal((await service.list('user-1')).length, 0)
})

test('updating a credential is user-scoped, re-encrypts it and resets the session state', async () => {
  const { connections: service, stored } = setup()
  const created = await service.create('user-1', 'chaoxing', 'old-secret')
  stored[0].sessionStatus = 'expired'
  const before = stored[0].encryptedCredential

  await assert.rejects(
    service.updateCredential('user-2', created.id, 'x'),
    (error: unknown) => error instanceof NotFoundException,
  )
  assert.equal(stored[0].encryptedCredential, before)
  assert.equal(stored[0].sessionStatus, 'expired')

  const updated = await service.updateCredential('user-1', created.id, 'new-secret')
  assert.equal(updated.sessionStatus, 'unknown')
  assert.ok(!JSON.stringify(updated).includes('new-secret'))
  assert.notEqual(stored[0].encryptedCredential, before)
  assert.notEqual(stored[0].encryptedCredential, 'new-secret')
})

test('check returns unknown for unregistered platforms and persists the result', async () => {
  const { connections: service, stored } = setup()

  const created = await service.create('user-1', 'educoder', 'credential')
  assert.deepEqual(await service.check('user-1', created.id), { sessionStatus: 'unknown' })
  assert.equal(stored[0].sessionStatus, 'unknown')
  await assert.rejects(
    service.check('user-2', created.id),
    (error: unknown) => error instanceof NotFoundException,
  )
})

test('check hands the decrypted credential to the platform adapter', async () => {
  const registry = new PlatformRegistry()
  const seen: Array<string | undefined> = []
  registry.register('chaoxing', context => {
    seen.push(context.credential)
    return fakeAdapter(context, { checkSession: async () => 'expired' })
  })
  const { connections: service, stored } = setup(registry)

  const created = await service.create('user-1', 'chaoxing', 'cookie=abc')
  assert.deepEqual(await service.check('user-1', created.id), { sessionStatus: 'expired' })
  assert.deepEqual(seen, ['cookie=abc'])
  assert.equal(stored[0].sessionStatus, 'expired')
})

test('sync without adapters records one honest skipped job per connection', async () => {
  const { connections, jobsService, homeworks } = setup()
  await connections.create('user-1', 'chaoxing', 'a')
  await connections.create('user-1', 'educoder', 'b')
  await connections.create('user-2', 'icourse163', 'c')

  const jobs = await jobsService.run('user-1')
  assert.deepEqual(jobs.map(job => job.platform).sort(), ['chaoxing', 'educoder'])
  for (const job of jobs) {
    assert.equal(job.status, 'skipped')
    assert.ok(job.finishedAt)
    assert.match(job.error ?? '', /尚未接入/)
  }
  assert.equal(homeworks.length, 0)
  assert.equal((await jobsService.list('user-1')).length, 2)
  assert.equal((await jobsService.list('user-2')).length, 0)
  assert.deepEqual(await jobsService.run('user-3'), [])
})

test('sync with a working adapter stores homework, bumps versions and marks the connection synced', async () => {
  const registry = new PlatformRegistry()
  registry.register('chaoxing', context => fakeAdapter(context))
  const { connections, jobsService, homeworks, stored } = setup(registry)
  await connections.create('user-1', 'chaoxing', 'cookie')

  const [job] = await jobsService.run('user-1')
  assert.equal(job.status, 'completed')
  assert.equal(job.error, null)
  assert.equal(homeworks.length, 2)
  assert.equal(homeworks[0].userId, 'user-1')
  assert.equal(homeworks[0].courseKey, 'course-1')
  assert.equal(homeworks[0].status, 'pending')
  assert.equal(homeworks[1].status, 'unknown')
  assert.equal(stored[0].sessionStatus, 'valid')
  assert.ok(stored[0].lastSyncedAt)

  await jobsService.run('user-1')
  assert.equal(homeworks.length, 2, 'repeat syncs must not duplicate homework')
  assert.deepEqual(homeworks.map(h => h.version), [2, 2])
})

test('sync failures are recorded as failed with the reason and store nothing', async () => {
  const registry = new PlatformRegistry()
  registry.register('chaoxing', context => fakeAdapter(context, {
    fetchCourses: async () => { throw new Error('timeout') },
  }))
  registry.register('educoder', context => fakeAdapter(context, { checkSession: async () => 'captcha' }))
  const { connections, jobsService, homeworks, stored } = setup(registry)
  await connections.create('user-1', 'chaoxing', 'a')
  await connections.create('user-1', 'educoder', 'b')

  const jobs = await jobsService.run('user-1')
  const byPlatform = Object.fromEntries(jobs.map(job => [job.platform, job]))
  assert.equal(byPlatform.chaoxing.status, 'failed')
  assert.match(byPlatform.chaoxing.error ?? '', /timeout/)
  assert.equal(byPlatform.educoder.status, 'failed')
  assert.match(byPlatform.educoder.error ?? '', /captcha/)
  assert.equal(homeworks.length, 0)
  assert.ok(stored.every(c => c.lastSyncedAt === null))
  assert.equal(stored.find(c => c.platform === 'educoder').sessionStatus, 'captcha')
})

test('scheduled runAll only syncs connections on supported platforms', async () => {
  const registry = new PlatformRegistry()
  registry.register('chaoxing', context => fakeAdapter(context))
  const { connections, jobsService, jobs } = setup(registry)
  await connections.create('user-1', 'chaoxing', 'a')
  await connections.create('user-2', 'chaoxing', 'b')
  await connections.create('user-2', 'educoder', 'c')

  assert.equal(await jobsService.runAll(), 2)
  assert.equal(jobs.length, 2)
  assert.ok(jobs.every(job => job.platform === 'chaoxing' && job.status === 'completed'))
})
