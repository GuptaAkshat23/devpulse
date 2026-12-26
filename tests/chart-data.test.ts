import { describe, expect, it } from 'vitest'
import { getCycleTimes, getWeeklyActivity } from '@/lib/chart-data'
import { makePR } from './make-pr'

const day = (n: number) => `2026-01-${String(n).padStart(2, '0')}`

describe('getCycleTimes', () => {
  it('keeps the 15 latest merges, oldest first', () => {
    // GitHub returns PRs newest first
    const prs = Array.from({ length: 20 }, (_, i) => 20 - i).map((n) =>
      makePR({ number: n, createdAt: `${day(n)}T00:00:00Z`, mergedAt: `${day(n)}T05:00:00Z` })
    )
    const result = getCycleTimes(prs)
    expect(result).toHaveLength(15)
    expect(result[0]).toMatchObject({ pr: '#6 PR 6', hours: 5 })
    expect(result[14].pr).toBe('#20 PR 20')
  })

  it('skips PRs that were not merged', () => {
    expect(getCycleTimes([makePR(), makePR({ state: 'CLOSED' })])).toEqual([])
  })
})

describe('getWeeklyActivity', () => {
  it('returns nothing without PRs', () => {
    expect(getWeeklyActivity([])).toEqual([])
  })

  it('keeps a week together across a month boundary', () => {
    const result = getWeeklyActivity([
      makePR({ createdAt: '2026-01-31T12:00:00Z' }),
      makePR({ createdAt: '2026-02-01T23:59:00Z' }), // Sunday, same week
      makePR({ createdAt: '2026-02-02T00:00:00Z' }), // Monday, next week
    ])
    expect(result).toEqual([
      { week: 'Jan 26', opened: 2, merged: 0 },
      { week: 'Feb 2', opened: 1, merged: 0 },
    ])
  })

  it('counts merges in the week they happened and fills quiet weeks', () => {
    const result = getWeeklyActivity([
      makePR({ createdAt: '2026-01-05T00:00:00Z', mergedAt: '2026-01-20T00:00:00Z' }),
    ])
    expect(result).toEqual([
      { week: 'Jan 5', opened: 1, merged: 0 },
      { week: 'Jan 12', opened: 0, merged: 0 },
      { week: 'Jan 19', opened: 0, merged: 1 },
    ])
  })

  it('shows at most the latest 12 weeks', () => {
    const result = getWeeklyActivity([
      makePR({ createdAt: '2025-01-06T00:00:00Z' }),
      makePR({ createdAt: '2026-01-05T00:00:00Z' }),
    ])
    expect(result).toHaveLength(12)
    expect(result[11]).toEqual({ week: 'Jan 5', opened: 1, merged: 0 })
  })
})
