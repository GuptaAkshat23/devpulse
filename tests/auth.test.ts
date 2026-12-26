import type { AdapterAccount } from 'next-auth/adapters'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { authOptions } from '@/lib/auth'
import { decryptToken } from '@/lib/token-crypto'

const { create } = vi.hoisted(() => ({ create: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: { account: { create } } }))

beforeEach(() => vi.stubEnv('NEXTAUTH_SECRET', 'test-secret'))
afterEach(() => vi.unstubAllEnvs())

it('links a GitHub account that comes with an expiring token', async () => {
  const known = {
    userId: 'user',
    type: 'oauth',
    provider: 'github',
    providerAccountId: '1',
    token_type: 'bearer',
    scope: 'repo',
  }
  await authOptions.adapter!.linkAccount!({
    ...known,
    access_token: 'gho_example',
    expires_at: 1,
    refresh_token: 'ghr_example',
    refresh_token_expires_in: 1,
  } as AdapterAccount)

  const { access_token, ...saved } = create.mock.calls[0][0].data
  expect(saved).toEqual(known)
  expect(decryptToken(access_token)).toBe('gho_example')
})
