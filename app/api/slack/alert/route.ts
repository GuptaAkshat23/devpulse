import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { apiErrorResponse, enforceRateLimit } from '@/lib/api-response'
import { getGitHubAccessToken } from '@/lib/get-access-token'
import { getRepoPRs } from '@/lib/github-prs'
import { getPeerReviews } from '@/lib/pr-metrics'
import { getUserRepos } from '@/lib/github-repos'
import { sendSlackMessage, buildStalePRBlocks, type StalePR } from '@/lib/slack'
import { NextRequest, NextResponse } from 'next/server'

const STALE_DAYS = 3
const MAX_REPOS = 10
const DAY_MS = 1000 * 60 * 60 * 24

/**
 * POST /api/slack/alert
 * Finds stale PRs in the user's most recently updated repos and sends a
 * Slack alert. Triggered from the settings page.
 */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const limited = await enforceRateLimit('slack-alert', session.user.id)
  if (limited) return limited

  try {
    const accessToken = await getGitHubAccessToken(session.user.id)
    const repos = (await getUserRepos(accessToken)).slice(0, MAX_REPOS)

    const results = await Promise.allSettled(
      repos.map(async (repo): Promise<StalePR[]> => {
        // The owner may be an org or another user, not the signed-in user
        const [owner] = repo.fullName.split('/')
        const { prs } = await getRepoPRs(accessToken, owner, repo.name, {
          states: ['OPEN'],
        })
        return prs
          .map((pr) => ({
            pr,
            daysOpen: Math.floor((Date.now() - Date.parse(pr.createdAt)) / DAY_MS),
          }))
          .filter(
            ({ pr, daysOpen }) =>
              daysOpen >= STALE_DAYS && getPeerReviews(pr).length === 0
          )
          .map(({ pr, daysOpen }) => ({
            title: pr.title,
            number: pr.number,
            author: pr.author,
            repo: repo.fullName,
            url: `https://github.com/${repo.fullName}/pull/${pr.number}`,
            daysOpen,
          }))
      })
    )

    const failures = results.filter((r) => r.status === 'rejected')
    // Don't report "no stale PRs" when nothing could be checked
    if (failures.length > 0 && failures.length === results.length) {
      throw failures[0].reason
    }
    const skipped =
      failures.length > 0 ? ` ${failures.length} repo(s) could not be checked.` : ''

    const stalePRs = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
    if (stalePRs.length === 0) {
      return NextResponse.json({ message: `No stale PRs found.${skipped}`, sent: false })
    }

    const result = await sendSlackMessage(
      session.user.id,
      buildStalePRBlocks(stalePRs, process.env.NEXTAUTH_URL ?? req.nextUrl.origin),
      `⚠️ ${stalePRs.length} stale PR(s) need attention`
    )
    if (!result.ok) {
      return NextResponse.json({ error: result.reason }, { status: 502 })
    }

    return NextResponse.json({
      message: `Alert sent for ${stalePRs.length} stale PR(s).${skipped}`,
      sent: true,
    })
  } catch (error) {
    return apiErrorResponse(error, 'Failed to send alert')
  }
}
