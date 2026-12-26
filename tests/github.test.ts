import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GitHubAPIError, NotFoundError, RateLimitError } from '@/lib/github-errors'
import { getRepoPRs, MAX_PRS } from '@/lib/github-prs'

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  })

const load = () => getRepoPRs('token', 'acme', 'app')

describe('GitHub errors', () => {
  it('recognises a GraphQL rate limit and fails without waiting for the reset', async () => {
    const reset = Math.floor(Date.now() / 1000) + 3600
    fetchMock.mockImplementation(async () =>
      json({ errors: [{ type: 'RATE_LIMITED', message: 'API rate limit exceeded' }] }, 200, {
        'x-ratelimit-remaining': '0',
        'x-ratelimit-reset': String(reset),
      })
    )
    const error = await load().catch((e) => e)
    expect(error).toBeInstanceOf(RateLimitError)
    expect(error.resetAt.getTime()).toBe(reset * 1000)
  })

  it('always gives a valid reset time', async () => {
    fetchMock.mockImplementation(async () => json({ message: 'secondary rate limit' }, 403))
    const error = await load().catch((e) => e)
    expect(error).toBeInstanceOf(RateLimitError)
    expect(() => error.resetAt.toISOString()).not.toThrow()
  })

  it('does not call every 403 a rate limit', async () => {
    fetchMock.mockImplementation(async () => json({ message: 'Resource protected by SAML' }, 403))
    const error = await load().catch((e) => e)
    expect(error).toBeInstanceOf(GitHubAPIError)
    expect(error.status).toBe(403)
  })

  it('reports a missing repo as not found', async () => {
    fetchMock.mockImplementation(async () =>
      json({ data: { repository: null }, errors: [{ type: 'NOT_FOUND', message: 'nope' }] })
    )
    await expect(load()).rejects.toBeInstanceOf(NotFoundError)
  })
})

describe('getRepoPRs', () => {
  const page = (hasNextPage: boolean) =>
    json({
      data: {
        repository: {
          pullRequests: {
            nodes: Array.from({ length: 50 }, (_, i) => ({
              id: String(i),
              number: i,
              title: 't',
              state: 'OPEN',
              author: null,
              createdAt: '2026-01-01T00:00:00Z',
              mergedAt: null,
              closedAt: null,
              additions: 0,
              deletions: 0,
              reviews: {
                nodes: [{ author: { login: 'me' }, submittedAt: null, state: 'PENDING' }],
              },
            })),
            pageInfo: { hasNextPage, endCursor: 'c' },
          },
        },
      },
    })

  it('stops at the cap and says so', async () => {
    fetchMock.mockImplementation(async () => page(true))
    const { prs, truncated } = await load()
    expect(prs).toHaveLength(MAX_PRS)
    expect(truncated).toBe(true)
  })

  it('drops unsubmitted reviews', async () => {
    fetchMock.mockImplementation(async () => page(false))
    const { prs, truncated } = await load()
    expect(truncated).toBe(false)
    expect(prs[0]).toMatchObject({ author: 'ghost', reviews: [] })
  })
})
