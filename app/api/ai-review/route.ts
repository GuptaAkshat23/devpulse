import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { apiErrorResponse, enforceRateLimit } from '@/lib/api-response'
import { getGitHubAccessToken } from '@/lib/get-access-token'
import { getPRDiff, formatDiffForAI, isPrivateRepo } from '@/lib/github-diff'
import { AIReviewError, generateReview } from '@/lib/ai-models'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'

// Room for Gemini to time out and Groq to take over
export const maxDuration = 90

const bodySchema = z.object({
  owner: z.string().min(1),
  repo: z.string().min(1),
  prNumber: z.number().int().positive(),
  prTitle: z.string().max(500).default(''),
})

const SYSTEM_PROMPT = `You are an expert code reviewer. Analyze the given PR diff and respond with a JSON object in this exact format:
{
  "summary": "2-3 sentence summary of what this PR does",
  "riskLevel": "low",
  "riskReason": "one sentence explaining the risk level",
  "reviewPoints": [
    "specific actionable review comment 1",
    "specific actionable review comment 2"
  ],
  "positives": [
    "something done well in this PR"
  ]
}
riskLevel must be exactly one of: low, medium, high
Respond ONLY with the JSON object, no markdown, no extra text.`

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body = bodySchema.safeParse(await req.json().catch(() => null))
  if (!body.success) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }
  const { owner, repo, prNumber, prTitle } = body.data

  const limited = await enforceRateLimit('ai-review', session.user.id)
  if (limited) return limited

  try {
    const accessToken = await getGitHubAccessToken(session.user.id)
    const [files, isPrivate] = await Promise.all([
      getPRDiff(accessToken, owner, repo, prNumber),
      isPrivateRepo(accessToken, owner, repo),
    ])
    const diff = formatDiffForAI(files)

    const review = await generateReview(
      SYSTEM_PROMPT,
      `PR Title: ${prTitle}\n\nDiff:\n${diff}`,
      isPrivate
    )

    return NextResponse.json({ review })
  } catch (error) {
    if (error instanceof AIReviewError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    return apiErrorResponse(error, 'Failed to generate review')
  }
}