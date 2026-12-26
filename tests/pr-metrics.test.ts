import { describe, expect, it } from 'vitest'
import { computeMetrics } from '@/lib/pr-metrics'
import { makePR, makeReview } from './make-pr'

describe('computeMetrics', () => {
  it('returns no averages for a repo with no PRs', () => {
    expect(computeMetrics([])).toEqual({
      totalPRs: 0,
      mergedPRs: 0,
      openPRs: 0,
      closedPRs: 0,
      mergeRate: 0,
      avgCycleTimeHours: null,
      avgTimeToFirstReviewHours: null,
      contributorStats: [],
    })
  })

  it('leaves open PRs out of the merge rate', () => {
    const metrics = computeMetrics([
      makePR({ number: 1, mergedAt: '2026-01-06T00:00:00Z' }),
      makePR({ number: 2, mergedAt: '2026-01-06T00:00:00Z' }),
      makePR({ number: 3, state: 'CLOSED' }),
      makePR({ number: 4 }),
    ])
    expect(metrics).toMatchObject({ mergedPRs: 2, closedPRs: 1, openPRs: 1, mergeRate: 67 })
  })

  it('averages cycle time over merged PRs only', () => {
    const metrics = computeMetrics([
      makePR({ number: 1, mergedAt: '2026-01-05T10:00:00Z' }),
      makePR({ number: 2, mergedAt: '2026-01-05T20:00:00Z' }),
      makePR({ number: 3, state: 'CLOSED', closedAt: '2026-02-05T00:00:00Z' }),
    ])
    expect(metrics.avgCycleTimeHours).toBe(15)
  })

  it('uses the earliest review, whatever order they arrive in', () => {
    const metrics = computeMetrics([
      makePR({
        reviews: [
          makeReview('bob', '2026-01-05T09:00:00Z'),
          makeReview('carol', '2026-01-05T04:00:00Z'),
        ],
      }),
    ])
    expect(metrics.avgTimeToFirstReviewHours).toBe(4)
  })

  it("ignores authors' reviews of their own PRs", () => {
    const metrics = computeMetrics([
      makePR({
        number: 1,
        reviews: [
          makeReview('alice', '2026-01-05T01:00:00Z'),
          makeReview('bob', '2026-01-05T06:00:00Z'),
        ],
      }),
      makePR({ number: 2, reviews: [makeReview('alice', '2026-01-05T01:00:00Z')] }),
    ])
    expect(metrics.avgTimeToFirstReviewHours).toBe(6)
    expect(metrics.contributorStats).toEqual([
      { username: 'alice', prsOpened: 2, prsReviewed: 0 },
      { username: 'bob', prsOpened: 0, prsReviewed: 1 },
    ])
  })
})
