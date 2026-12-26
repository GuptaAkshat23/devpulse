import { Octokit } from 'octokit'

export function getOctokit(accessToken: string): Octokit {
  return new Octokit({
    auth: accessToken,
    // Octokit's throttling spaces GraphQL calls a second apart and, once out of
    // quota, waits for the reset (up to an hour). Both hang a serverless
    // request, so let rate limit errors through; see toGitHubError.
    throttle: { enabled: false },
    retry: { doNotRetry: [400, 401, 403, 404, 410, 422, 429, 451] },
  })
}
