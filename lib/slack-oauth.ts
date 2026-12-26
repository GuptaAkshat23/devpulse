export const SLACK_STATE_COOKIE = 'devpulse.slack-oauth-state'

export const slackStateCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax', // must be sent when Slack redirects back to us
  path: '/api/slack',
  maxAge: 10 * 60,
} as const
