import type { PullRequest, PRReview } from '@/lib/github-prs'

export function makePR(overrides: Partial<PullRequest> = {}): PullRequest {
  const number = overrides.number ?? 1
  const mergedAt = overrides.mergedAt ?? null
  return {
    id: `pr-${number}`,
    number,
    title: `PR ${number}`,
    state: mergedAt ? 'MERGED' : 'OPEN',
    author: 'alice',
    createdAt: '2026-01-05T00:00:00Z',
    mergedAt,
    closedAt: mergedAt,
    additions: 1,
    deletions: 1,
    reviews: [],
    ...overrides,
  }
}

export function makeReview(author: string, submittedAt: string): PRReview {
  return { author, submittedAt, state: 'COMMENTED' }
}
