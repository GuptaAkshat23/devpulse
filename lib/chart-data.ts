import type { PullRequest } from '@/lib/github-prs'

const WEEK_MS = 7 * 24 * 60 * 60 * 1000
const MAX_WEEKS = 12

export type WeeklyActivity = {
  week: string      // Monday the week starts on, e.g. "Jan 26"
  opened: number
  merged: number
}

/** Timestamp of the Monday (00:00 UTC) of the week containing the date. */
function getWeekStart(dateStr: string): number {
  const date = new Date(dateStr)
  const daysSinceMonday = (date.getUTCDay() + 6) % 7
  return Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate() - daysSinceMonday
  )
}

function getWeekLabel(weekStart: number): string {
  return new Date(weekStart).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

function countByWeek(dates: string[]): Map<number, number> {
  const counts = new Map<number, number>()
  dates.forEach((date) => {
    const week = getWeekStart(date)
    counts.set(week, (counts.get(week) ?? 0) + 1)
  })
  return counts
}

/**
 * Counts PRs opened vs merged per Monday-based UTC week, oldest first.
 * Covers up to 12 weeks ending at the latest activity. Quiet weeks are
 * included as zeros so the line chart's time axis stays even.
 */
export function getWeeklyActivity(prs: PullRequest[]): WeeklyActivity[] {
  if (prs.length === 0) return []

  const opened = countByWeek(prs.map((pr) => pr.createdAt))
  const merged = countByWeek(prs.flatMap((pr) => pr.mergedAt ?? []))
  const weeks = [...opened.keys(), ...merged.keys()].sort((a, b) => a - b)
  const last = weeks[weeks.length - 1]
  const first = Math.max(weeks[0], last - (MAX_WEEKS - 1) * WEEK_MS)

  const activity: WeeklyActivity[] = []
  for (let week = first; week <= last; week += WEEK_MS) {
    activity.push({
      week: getWeekLabel(week),
      opened: opened.get(week) ?? 0,
      merged: merged.get(week) ?? 0,
    })
  }
  return activity
}

/**
 * Returns cycle time (hours open → merged) for each merged PR.
 * Used for the cycle time bar chart: the 15 latest merges, oldest first.
 * Only includes merged PRs — closed/abandoned ones skew the data.
 */
export type PRCycleTime = {
  pr: string      // short label e.g. "#1 fix auth"
  hours: number
  days: number    // hours / 24, for display
}

export function getCycleTimes(prs: PullRequest[]): PRCycleTime[] {
  return prs
    .filter((pr) => pr.state === 'MERGED' && pr.mergedAt)
    .sort((a, b) => Date.parse(a.mergedAt!) - Date.parse(b.mergedAt!))
    .slice(-15)
    .map((pr) => {
      const hours = Math.round(
        (new Date(pr.mergedAt!).getTime() - new Date(pr.createdAt).getTime()) /
          (1000 * 60 * 60)
      )
      return {
        pr: `#${pr.number} ${pr.title.slice(0, 20)}${pr.title.length > 20 ? '...' : ''}`,
        hours,
        days: Math.round((hours / 24) * 10) / 10,
      }
    })
}