import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { apiErrorResponse, enforceRateLimit } from '@/lib/api-response'
import { getGitHubAccessToken } from '@/lib/get-access-token'
import { getRepoPRs } from '@/lib/github-prs'
import { computeMetrics } from '@/lib/pr-metrics'
import { NextRequest, NextResponse } from 'next/server'

/**
 * GET /api/prs?owner=akshat&repo=devpulse
 *
 * Returns PR list + computed metrics for a single repo.
 * owner and repo come from URL search params.
 */
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Read query params from the URL
  const { searchParams } = new URL(req.url)
  const owner = searchParams.get('owner')
  const repo = searchParams.get('repo')

  if (!owner || !repo) {
    return NextResponse.json(
      { error: 'Missing owner or repo query params' },
      { status: 400 }
    )
  }

  const limited = await enforceRateLimit('prs', session.user.id)
  if (limited) return limited

  try {
    const accessToken = await getGitHubAccessToken(session.user.id)
    const { prs, truncated } = await getRepoPRs(accessToken, owner, repo)
    const metrics = computeMetrics(prs)

    return NextResponse.json({ prs, metrics, truncated })
  } catch (error) {
    return apiErrorResponse(error, 'Failed to fetch PR data')
  }
}
