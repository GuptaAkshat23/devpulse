import { RequestError } from 'octokit'

/**
 * Thrown when the GitHub API rate limit is exceeded.
 * The resetAt field tells us when we can try again.
 */
export class RateLimitError extends Error {
  resetAt: Date

  constructor(resetAt: Date) {
    super('GitHub API rate limit exceeded')
    this.name = 'RateLimitError'
    this.resetAt = resetAt
  }
}

/**
 * Thrown when a requested GitHub resource doesn't exist
 * or the token doesn't have permission to see it.
 */
export class NotFoundError extends Error {
  constructor(message = 'GitHub resource not found') {
    super(message)
    this.name = 'NotFoundError'
  }
}

/**
 * Thrown for any other unexpected GitHub API failure.
 */
export class GitHubAPIError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'GitHubAPIError'
    this.status = status
  }
}

type Headers = Record<string, string | number | undefined>

function getResetAt(headers: Headers): Date {
  const retryAfter = Number(headers['retry-after'])
  if (retryAfter > 0) return new Date(Date.now() + retryAfter * 1000)

  const reset = Number(headers['x-ratelimit-reset'])
  if (reset > 0) return new Date(reset * 1000)

  return new Date(Date.now() + 60_000) // GitHub's advice when neither is sent
}

/**
 * Converts any error thrown by Octokit into one of the classes above.
 * Errors that didn't come from GitHub are returned unchanged.
 */
export function toGitHubError(error: unknown): unknown {
  if (error instanceof RequestError) {
    const headers: Headers = error.response?.headers ?? {}
    // A 403 can also mean "forbidden", so check it really is a rate limit
    const isRateLimit =
      error.status === 429 ||
      (error.status === 403 &&
        (String(headers['x-ratelimit-remaining']) === '0' ||
          headers['retry-after'] !== undefined ||
          /rate limit/i.test(error.message)))

    if (isRateLimit) return new RateLimitError(getResetAt(headers))
    if (error.status === 404) return new NotFoundError(error.message)
    return new GitHubAPIError(error.message, error.status)
  }

  // GraphQL reports failures in the body of a 200 response
  if (error instanceof Error && error.name === 'GraphqlResponseError') {
    const { errors = [], headers = {} } = error as Error & {
      errors?: { type?: string }[]
      headers?: Headers
    }
    const types = errors.map((e) => e.type)
    if (types.some((type) => type === 'RATE_LIMITED' || type === 'RATE_LIMIT')) {
      return new RateLimitError(getResetAt(headers))
    }
    if (types.includes('NOT_FOUND')) return new NotFoundError(error.message)
    return new GitHubAPIError(error.message, types.includes('FORBIDDEN') ? 403 : 502)
  }

  return error
}
