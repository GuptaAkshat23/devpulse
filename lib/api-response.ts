import { NextResponse } from 'next/server'
import { GitHubAPIError, NotFoundError, RateLimitError } from '@/lib/github-errors'
import { checkRateLimit, type RateLimitName } from '@/lib/rate-limit'
import { TokenUnavailableError } from '@/lib/token-crypto'

function tooManyRequests(error: string, resetAt: Date) {
  const seconds = Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1000))
  return NextResponse.json(
    { error, retryAt: resetAt.toISOString() },
    { status: 429, headers: { 'Retry-After': String(seconds) } }
  )
}

/**
 * Turns an error from a route into a response the UI can show.
 * Unexpected errors are logged and hidden behind the fallback message.
 */
export function apiErrorResponse(error: unknown, fallback: string) {
  if (error instanceof RateLimitError) {
    return tooManyRequests('GitHub rate limit exceeded. Try again later.', error.resetAt)
  }
  if (
    error instanceof TokenUnavailableError ||
    (error instanceof GitHubAPIError && error.status === 401)
  ) {
    return NextResponse.json(
      { error: 'GitHub access has expired. Sign out and sign in again.' },
      { status: 401 }
    )
  }
  if (error instanceof NotFoundError) {
    return NextResponse.json(
      { error: "Not found on GitHub, or you don't have access to it." },
      { status: 404 }
    )
  }
  if (error instanceof GitHubAPIError && error.status === 403) {
    return NextResponse.json(
      { error: 'GitHub denied access. Your organization may need to approve DevPulse.' },
      { status: 403 }
    )
  }

  console.error(`${fallback}:`, error)
  return NextResponse.json({ error: fallback }, { status: 500 })
}

/** Returns a 429 response if the user is over the limit, otherwise null. */
export async function enforceRateLimit(name: RateLimitName, userId: string) {
  const { allowed, reset } = await checkRateLimit(name, userId)
  return allowed
    ? null
    : tooManyRequests('Too many requests. Please wait a moment.', new Date(reset))
}
