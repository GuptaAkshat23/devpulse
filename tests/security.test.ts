import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { checkRateLimit } from '@/lib/rate-limit'
import { decryptToken, encryptToken, TokenUnavailableError } from '@/lib/token-crypto'

describe('token encryption', () => {
  beforeEach(() => vi.stubEnv('NEXTAUTH_SECRET', 'test-secret'))
  afterEach(() => vi.unstubAllEnvs())

  it('round-trips without exposing the token', () => {
    const stored = encryptToken('gho_example')
    expect(stored).not.toContain('gho_example')
    expect(encryptToken('gho_example')).not.toBe(stored)
    expect(decryptToken(stored)).toBe('gho_example')
  })

  it('still reads tokens saved before encryption', () => {
    expect(decryptToken('gho_legacy')).toBe('gho_legacy')
  })

  it('rejects tampered values and changed secrets', () => {
    const stored = encryptToken('gho_example')
    expect(() => decryptToken('enc:v1:AAAA')).toThrow(TokenUnavailableError)
    vi.stubEnv('NEXTAUTH_SECRET', 'another-secret')
    expect(() => decryptToken(stored)).toThrow(TokenUnavailableError)
  })
})

describe('in-memory rate limit', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('limits each user separately and resets after a minute', async () => {
    const hit = async (user: string) => (await checkRateLimit('slack-alert', user)).allowed
    expect([await hit('a'), await hit('a'), await hit('a'), await hit('a')]).toEqual([
      true, true, true, false,
    ])
    expect(await hit('b')).toBe(true)
    vi.advanceTimersByTime(60_001)
    expect(await hit('a')).toBe(true)
  })
})
