import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { apiErrorResponse } from '@/lib/api-response'
import { getGitHubAccessToken } from '@/lib/get-access-token'
import { getUserRepos } from '@/lib/github-repos'
import { getCachedRepos, setCachedRepos } from '@/lib/repo-cache'
import { NextResponse } from 'next/server'

export async function GET() {
  // 1. Get the logged-in user's session
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const userId = session.user.id

  try {
    // 2. Check cache first — avoid hitting GitHub if data is fresh
    const cached = await getCachedRepos(userId)
    if (cached) {
      return NextResponse.json({
        repos: cached,
        source: 'cache',  // useful for debugging
      })
    }

    // 3. Cache miss — fetch from GitHub
    const accessToken = await getGitHubAccessToken(userId)
    const repos = await getUserRepos(accessToken)

    // 4. Store in cache for next request
    await setCachedRepos(userId, repos)

    return NextResponse.json({
      repos,
      source: 'github',
    })
  } catch (error) {
    return apiErrorResponse(error, 'Failed to fetch repositories')
  }
}
