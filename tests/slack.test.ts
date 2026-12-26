import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  slackIntegration: {
    upsert: vi.fn(),
    findUnique: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
  },
  getRepoPRs: vi.fn(),
  fetch: vi.fn(),
  userId: '',
}))
vi.mock('next-auth', () => ({
  getServerSession: async () => ({ user: { id: mocks.userId } }),
}))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/prisma', () => ({ prisma: { slackIntegration: mocks.slackIntegration } }))
vi.mock('@/lib/get-access-token', () => ({ getGitHubAccessToken: async () => 'token' }))
vi.mock('@/lib/github-repos', () => ({
  getUserRepos: async () => [
    { name: 'app', fullName: 'acme/app' },
    { name: 'site', fullName: 'bob/site' },
  ],
}))
vi.mock('@/lib/github-prs', () => ({ getRepoPRs: mocks.getRepoPRs }))

import { POST as sendAlert } from '@/app/api/slack/alert/route'
import { GET as callback } from '@/app/api/slack/callback/route'
import { GET as connect } from '@/app/api/slack/connect/route'
import { DELETE as disconnect, PATCH as saveChannel } from '@/app/api/slack/settings/route'
import { RateLimitError } from '@/lib/github-errors'
import { buildStalePRBlocks } from '@/lib/slack'
import { decryptToken } from '@/lib/token-crypto'
import { makePR, makeReview } from './make-pr'

let testNumber = 0
beforeEach(() => {
  vi.clearAllMocks()
  mocks.userId = `user-${++testNumber}` // avoids sharing rate limits between tests
  vi.stubGlobal('fetch', mocks.fetch)
  vi.stubEnv('NEXTAUTH_SECRET', 'test-secret')
  vi.stubEnv('NEXTAUTH_URL', 'https://devpulse.test')
  vi.stubEnv('SLACK_CLIENT_ID', 'id')
  vi.stubEnv('SLACK_CLIENT_SECRET', 'secret')
  vi.stubEnv('SLACK_REDIRECT_URI', 'https://devpulse.test/api/slack/callback')
  mocks.slackIntegration.findUnique.mockResolvedValue({ botToken: 'xoxb', channelName: 'dev' })
  mocks.fetch.mockImplementation(async () => Response.json({ ok: true }))
})

describe('Slack OAuth', () => {
  const finish = (state: string, cookie?: string) =>
    callback(
      new NextRequest(`https://devpulse.test/api/slack/callback?code=1${state}`, {
        headers: cookie ? { cookie: `devpulse.slack-oauth-state=${cookie}` } : {},
      })
    )

  it('rejects callbacks this browser did not start', async () => {
    for (const res of [await finish(''), await finish('&state=x'), await finish('&state=x', 'y')]) {
      expect(res.headers.get('location')).toContain('error=slack_auth')
    }
    expect(mocks.fetch).not.toHaveBeenCalled()
  })

  it('stores an encrypted token when the state matches', async () => {
    const start = await connect()
    const state = new URL(start.headers.get('location')!).searchParams.get('state')!
    expect(start.headers.get('set-cookie')).toContain(state)

    mocks.fetch.mockImplementation(async () =>
      Response.json({ ok: true, team: { id: 'T', name: 'Team' }, access_token: 'xoxb-new' })
    )
    const res = await finish(`&state=${state}`, state)
    expect(res.headers.get('location')).toContain('success=slack_connected')
    const { botToken } = mocks.slackIntegration.upsert.mock.calls[0][0].create
    expect(botToken).not.toContain('xoxb-new')
    expect(decryptToken(botToken)).toBe('xoxb-new')
  })
})

describe('stale PR alert', () => {
  const alert = () =>
    sendAlert(new NextRequest('https://devpulse.test/api/slack/alert', { method: 'POST' }))
  const sent = () => JSON.parse(mocks.fetch.mock.calls[0][1].body)

  it('uses the repo owner, the chosen channel and only unreviewed PRs', async () => {
    mocks.getRepoPRs.mockImplementation(async (_token, owner) => ({
      truncated: false,
      prs:
        owner === 'acme'
          ? [
              makePR({ number: 7, reviews: [makeReview('alice', '2026-01-06T00:00:00Z')] }),
              makePR({ number: 8, reviews: [makeReview('bob', '2026-01-06T00:00:00Z')] }),
              makePR({ number: 9, createdAt: new Date().toISOString() }),
            ]
          : [],
    }))
    expect((await alert()).status).toBe(200)
    expect(mocks.getRepoPRs).toHaveBeenCalledWith('token', 'acme', 'app', { states: ['OPEN'] })
    expect(sent().channel).toBe('#dev')
    const body = JSON.stringify(sent().blocks)
    expect(body).toContain('https://github.com/acme/app/pull/7')
    expect(body).not.toMatch(/pull\/[89]/)
    expect(body).toContain('https://devpulse.test')
  })

  it('says why Slack refused the message', async () => {
    mocks.getRepoPRs.mockResolvedValue({ prs: [makePR()], truncated: false })
    mocks.fetch.mockImplementation(async () =>
      Response.json({ ok: false, error: 'channel_not_found' })
    )
    const res = await alert()
    expect(res.status).toBe(502)
    expect((await res.json()).error).toContain('#dev was not found')
  })

  it('does not claim there are no stale PRs when every repo failed', async () => {
    mocks.getRepoPRs.mockRejectedValue(new RateLimitError(new Date(Date.now() + 1000)))
    expect((await alert()).status).toBe(429)
  })

  it('stays within Slack limits and escapes titles', () => {
    const prs = Array.from({ length: 100 }, (_, i) => ({
      title: '<!channel> & more',
      number: i,
      author: 'a',
      repo: 'acme/app',
      url: 'https://github.com/x',
      daysOpen: i,
    }))
    const blocks = buildStalePRBlocks(prs, 'https://devpulse.test')
    expect(blocks.length).toBeLessThanOrEqual(50)
    expect(JSON.stringify(blocks)).not.toContain('<!channel>')
    expect(JSON.stringify(blocks)).toContain('Showing the 40 oldest')
  })
})

describe('Slack settings', () => {
  const save = (channel: unknown) =>
    saveChannel(
      new NextRequest('https://devpulse.test/api/slack/settings', {
        method: 'PATCH',
        body: JSON.stringify({ channel }),
      })
    )

  it('saves a cleaned-up channel for this user only', async () => {
    mocks.slackIntegration.updateMany.mockResolvedValue({ count: 1 })
    expect(await (await save(' #Team-PRs ')).json()).toEqual({ channelName: 'team-prs' })
    expect(mocks.slackIntegration.updateMany).toHaveBeenCalledWith({
      where: { userId: mocks.userId },
      data: { channelName: 'team-prs' },
    })
  })

  it.each(['', 'two words', 5])('rejects %j as a channel', async (channel) => {
    expect((await save(channel)).status).toBe(400)
  })

  it('disconnects even if Slack is unreachable', async () => {
    mocks.fetch.mockRejectedValue(new Error('offline'))
    expect((await disconnect()).status).toBe(200)
    expect(mocks.slackIntegration.deleteMany).toHaveBeenCalledWith({
      where: { userId: mocks.userId },
    })
  })
})
