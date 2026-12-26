import { Ratelimit } from '@upstash/ratelimit'
import { Redis } from '@upstash/redis'

const WINDOW_MS = 60_000

/** Requests allowed per user per minute. */
const LIMITS = {
  'ai-review': 10, // spends the shared AI quota
  prs: 30,
  'slack-alert': 3,
} as const

export type RateLimitName = keyof typeof LIMITS

type RateLimitResult = { allowed: boolean; reset: number }

/**
 * Upstash shares counts between server instances. It is only used when
 * configured; otherwise counts are kept in this instance's memory, which is
 * weaker on serverless but needs no setup.
 */
const hasUpstash =
  !!process.env.UPSTASH_REDIS_REST_URL && !!process.env.UPSTASH_REDIS_REST_TOKEN

const upstashLimiters = new Map<RateLimitName, Ratelimit>()

function getUpstashLimiter(name: RateLimitName): Ratelimit {
  let limiter = upstashLimiters.get(name)
  if (!limiter) {
    limiter = new Ratelimit({
      redis: Redis.fromEnv(),
      limiter: Ratelimit.slidingWindow(LIMITS[name], '60 s'),
      prefix: `devpulse:${name}`,
    })
    upstashLimiters.set(name, limiter)
  }
  return limiter
}

const windows = new Map<string, { count: number; reset: number }>()

function checkInMemory(name: RateLimitName, userId: string): RateLimitResult {
  const now = Date.now()
  for (const [key, window] of windows) {
    if (window.reset <= now) windows.delete(key)
  }

  const key = `${name}:${userId}`
  const window = windows.get(key) ?? { count: 0, reset: now + WINDOW_MS }
  window.count += 1
  windows.set(key, window)
  return { allowed: window.count <= LIMITS[name], reset: window.reset }
}

export async function checkRateLimit(
  name: RateLimitName,
  userId: string
): Promise<RateLimitResult> {
  if (hasUpstash) {
    try {
      const { success, reset } = await getUpstashLimiter(name).limit(userId)
      return { allowed: success, reset }
    } catch (error) {
      console.error('Upstash rate limit failed, using memory:', error)
    }
  }
  return checkInMemory(name, userId)
}
