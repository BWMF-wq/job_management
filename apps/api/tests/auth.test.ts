import 'reflect-metadata'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AuthService } from '../src/auth/auth.service'
import { AuthGuard } from '../src/auth/auth.guard'
import {
  encryptCredential,
  decryptCredential,
  hashPassword,
  verifyPassword,
} from '../src/auth/crypto.util'

function makeUser(id: string, email: string, passwordHash: string | null) {
  return { id, email, passwordHash, emailVerified: null, createdAt: new Date('2026-01-01T00:00:00Z') }
}

/** In-memory stand-in for the PrismaService slice AuthService/AuthGuard use. */
function mockPrisma() {
  const users = new Map<string, ReturnType<typeof makeUser>>()
  const sessions = new Map<string, { token: string; userId: string; expiresAt: Date }>()
  return {
    prisma: {
      user: {
        findUnique: async ({ where }: { where: { id?: string; email?: string } }) => {
          if (where.id) return users.get(where.id) ?? null
          if (where.email) return [...users.values()].find(u => u.email === where.email) ?? null
          return null
        },
        create: async ({ data }: { data: { email: string; passwordHash: string } }) => {
          const user = makeUser(`user-${users.size + 1}`, data.email, data.passwordHash)
          users.set(user.id, user)
          return user
        },
      },
      authSession: {
        create: async ({ data }: { data: { token: string; userId: string; expiresAt: Date } }) => {
          sessions.set(data.token, data)
          return data
        },
        findUnique: async ({ where, include }: { where: { token: string }; include?: { user?: boolean } }) => {
          const session = sessions.get(where.token) ?? null
          if (!session) return null
          if (include?.user) return { ...session, user: users.get(session.userId) }
          return session
        },
      },
    } as never,
    users,
    sessions,
  }
}

const { UnauthorizedException, ConflictException } = require('@nestjs/common')

test('register → login → me token flow works with hashed passwords', async () => {
  const { prisma, users, sessions } = mockPrisma()
  const service = new AuthService(prisma)

  const registered = await service.register('student@example.com', 'secret-password')
  assert.equal(registered.user.email, 'student@example.com')
  assert.match(registered.token, /^[a-f0-9]{64}$/)
  assert.equal(sessions.size, 1)
  const stored = [...users.values()][0]
  assert.notEqual(stored.passwordHash, 'secret-password')
  assert.ok(stored.passwordHash!.includes(':'))

  const loggedIn = await service.login('student@example.com', 'secret-password')
  assert.equal(loggedIn.user.id, registered.user.id)
  assert.equal(sessions.size, 2)

  const profile = await service.me(registered.user.id)
  assert.equal(profile.email, 'student@example.com')
})

test('register rejects a duplicate email', async () => {
  const { prisma } = mockPrisma()
  const service = new AuthService(prisma)
  await service.register('dup@example.com', 'password-1')
  await assert.rejects(
    service.register('dup@example.com', 'password-2'),
    (error: unknown) => error instanceof ConflictException,
  )
})

test('login rejects a wrong password', async () => {
  const { prisma } = mockPrisma()
  const service = new AuthService(prisma)
  await service.register('student@example.com', 'correct-password')
  await assert.rejects(
    service.login('student@example.com', 'wrong-password'),
    (error: unknown) => error instanceof UnauthorizedException,
  )
})

test('AuthGuard rejects missing, invalid, and expired tokens; accepts a valid one', async () => {
  const { prisma, users, sessions } = mockPrisma()
  const guard = new AuthGuard(prisma)
  const context = (authorization?: string) => ({
    switchToHttp: () => ({ getRequest: () => ({ headers: { authorization } }) }),
  }) as never

  await assert.rejects(guard.canActivate(context()), (e: unknown) => e instanceof UnauthorizedException)
  await assert.rejects(guard.canActivate(context('Bearer bogus')), (e: unknown) => e instanceof UnauthorizedException)

  const user = makeUser('user-1', 'guard@example.com', hashPassword('pw'))
  users.set(user.id, user)
  sessions.set('valid-token', { token: 'valid-token', userId: user.id, expiresAt: new Date(Date.now() + 60_000) })
  sessions.set('expired-token', { token: 'expired-token', userId: user.id, expiresAt: new Date(Date.now() - 1) })

  await assert.rejects(guard.canActivate(context('Bearer expired-token')), (e: unknown) => e instanceof UnauthorizedException)

  let granted: { headers: Record<string, string>; user?: { id: string } } | null = null
  const validContext = {
    switchToHttp: () => ({ getRequest: () => (granted = { headers: { authorization: 'Bearer valid-token' } }) }),
  } as never
  assert.equal(await guard.canActivate(validContext), true)
  assert.equal(granted!.user!.id, 'user-1')
})

test('password hashing and credential encryption round-trip safely', () => {
  const hash = hashPassword('correct horse')
  assert.ok(verifyPassword('correct horse', hash))
  assert.equal(verifyPassword('wrong', hash), false)
  assert.equal(verifyPassword('anything', 'malformed'), false)

  const encrypted = encryptCredential('my-platform-secret')
  assert.notEqual(encrypted, 'my-platform-secret')
  assert.equal(decryptCredential(encrypted), 'my-platform-secret')
  assert.equal(decryptCredential('garbage'), null)
})
