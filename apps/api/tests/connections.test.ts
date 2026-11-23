import 'reflect-metadata'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PlatformRegistry } from '../src/platforms/platform.registry'
import { SyncService } from '../src/sync/sync.service'
import { ConnectionsService } from '../src/connections/connections.service'
import { SyncJobsService } from '../src/sync-jobs/sync-jobs.service'

interface StoredConnection {
  id: string
  userId: string
  platform: string
  encryptedCredential: string | null
  sessionStatus: string
  lastSyncedAt: Date | null
  createdAt: Date
}

function mockPrisma() {
  const connections: StoredConnection[] = []
  const jobs: Array<{
    id: string
    userId: string
    platform: string
    status: string
    startedAt: Date
    finishedAt: Date | null
    error: string | null
  }> = []
  let counter = 0
  return {
    prisma: {
      platformConnection: {
        findMany: async ({ where }: { where: { userId: string } }) =>
          connections.filter(c => c.userId === where.userId),
        findFirst: async ({ where }: { where: { id: string; userId: string } }) =>
          connections.find(c => c.id === where.id && c.userId === where.userId) ?? null,
        create: async ({ data }: { data: Partial<StoredConnection> }) => {
          const connection: StoredConnection = {
            id: `conn-${++counter}`,
            userId: data.userId!,
            platform: data.platform!,
            encryptedCredential: data.encryptedCredential ?? null,
            sessionStatus: data.sessionStatus ?? 'unknown',
            lastSyncedAt: null,
            createdAt: new Date(),
          }
          connections.push(connection)
          return connection
        },
        update: async ({ where, data }: { where: { id: string }; data: Partial<StoredConnection> }) => {
          const connection = connections.find(c => c.id === where.id)!
          Object.assign(connection, data)
          return connection
        },
        deleteMany: async ({ where }: { where: { id: string; userId: string } }) => {
          const index = connections.findIndex(c => c.id === where.id && c.userId === where.userId)
          if (index >= 0) connections.splice(index, 1)
          return { count: index >= 0 ? 1 : 0 }
        },
      },
      syncJob: {
        findMany: async ({ where }: { where: { userId: string } }) =>
          jobs.filter(j => j.userId === where.userId).slice().reverse(),
        create: async ({ data }: { data: { userId: string; platform: string; status: string } }) => {
          const job = {
            id: `job-${++counter}`,
            userId: data.userId,
            platform: data.platform,
            status: data.status,
            startedAt: new Date(),
            finishedAt: null,
            error: null,
          }
          jobs.push(job)
          return job
        },
        update: async ({ where, data }: { where: { id: string }; data: Partial<typeof jobs[number]> }) => {
          const job = jobs.find(j => j.id === where.id)!
          Object.assign(job, data)
          return job
        },
      },
    } as never,
    connections,
    jobs,
  }
}

const { NotFoundException } = require('@nestjs/common')

test('connection CRUD is user-isolated and never exposes the credential', async () => {
  const { prisma, connections } = mockPrisma()
  const sync = new SyncService(new PlatformRegistry())
  const service = new ConnectionsService(prisma, sync)

  const created = await service.create('user-1', 'chaoxing', 'super-secret-credential')
  assert.equal(created.platform, 'chaoxing')
  assert.equal(created.sessionStatus, 'unknown')
  assert.ok(!JSON.stringify(created).includes('super-secret-credential'))
  assert.notEqual(connections[0].encryptedCredential, 'super-secret-credential')

  await service.create('user-2', 'educoder', 'other-secret')
  assert.equal((await service.list('user-1')).length, 1)
  assert.equal((await service.list('user-2')).length, 1)

  const other = await service.create('user-2', 'chaoxing', 'x')
  await assert.rejects(
    service.remove('user-1', other.id),
    (error: unknown) => error instanceof NotFoundException,
  )
  assert.equal(connections.length, 3)

  await service.remove('user-1', created.id)
  assert.equal((await service.list('user-1')).length, 0)
})

test('check returns unknown for unregistered platforms and persists the result', async () => {
  const { prisma, connections } = mockPrisma()
  const sync = new SyncService(new PlatformRegistry())
  const service = new ConnectionsService(prisma, sync)

  const created = await service.create('user-1', 'educoder', 'credential')
  assert.deepEqual(await service.check('user-1', created.id), { sessionStatus: 'unknown' })
  assert.equal(connections[0].sessionStatus, 'unknown')
  await assert.rejects(
    service.check('user-2', created.id),
    (error: unknown) => error instanceof NotFoundException,
  )
})

test('sync-jobs records and lists a completed job for the right user', async () => {
  const { prisma, jobs } = mockPrisma()
  const sync = new SyncService(new PlatformRegistry())
  const connections = new ConnectionsService(prisma, sync)
  const jobsService = new SyncJobsService(prisma)

  await connections.create('user-1', 'chaoxing', 'credential')
  const job = await jobsService.run('user-1')
  assert.equal(job.status, 'completed')
  assert.ok(job.finishedAt)
  assert.equal(job.error, null)

  const listed = await jobsService.list('user-1')
  assert.equal(listed.length, 1)
  assert.equal((await jobsService.list('user-2')).length, 0)
  assert.equal(jobs.length, 1)
})
