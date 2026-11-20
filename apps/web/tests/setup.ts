import { afterEach, beforeEach, vi } from 'vitest'
import { cleanup } from '@testing-library/react'
import { locks } from 'node:worker_threads'
import { STORAGE_KEY } from '../src/features/homework/storage'

// jsdom lacks Web Locks. Use Node 24's native LockManager, not a mocked app writer.
beforeEach(() => {
  Object.defineProperty(navigator, 'locks', { configurable: true, value: locks })
})
afterEach(async () => {
  cleanup()
  await locks.request(STORAGE_KEY, () => {})
  vi.restoreAllMocks()
  vi.useRealTimers()
  localStorage.clear()
})
