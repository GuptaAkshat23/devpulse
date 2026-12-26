import { prisma } from '@/lib/prisma'
import { decryptToken } from '@/lib/token-crypto'

export const DEFAULT_CHANNEL = 'general'

// Slack rejects messages with more than 50 blocks
const MAX_LISTED_PRS = 40
const MAX_TITLE_LENGTH = 200

export type SlackSendResult = { ok: true } | { ok: false; reason: string }

function describeSlackError(code: string, channel: string): string {
  switch (code) {
    case 'channel_not_found':
    case 'is_archived':
      return `Slack channel ${channel} was not found. Choose another channel.`
    case 'not_in_channel':
      return `Invite the DevPulse app to ${channel}, or choose another channel.`
    case 'invalid_auth':
    case 'account_inactive':
    case 'token_revoked':
      return 'Slack access has expired. Disconnect and connect Slack again.'
    default:
      return `Slack rejected the message (${code}).`
  }
}

/**
 * Sends a Block Kit message to the user's chosen Slack channel.
 */
export async function sendSlackMessage(
  userId: string,
  blocks: object[],
  text: string // fallback text for notifications
): Promise<SlackSendResult> {
  const integration = await prisma.slackIntegration.findUnique({
    where: { userId },
  })
  if (!integration) return { ok: false, reason: 'Slack is not connected.' }

  const channel = `#${integration.channelName ?? DEFAULT_CHANNEL}`

  let token: string
  try {
    token = decryptToken(integration.botToken)
  } catch {
    return { ok: false, reason: describeSlackError('invalid_auth', channel) }
  }

  const res = await fetch('https://slack.com/api/chat.postMessage', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ channel, blocks, text }),
  })

  const data = await res.json()
  if (!data.ok) {
    console.error('Slack send error:', data.error)
    return { ok: false, reason: describeSlackError(data.error, channel) }
  }
  return { ok: true }
}

/** Escapes the characters Slack treats as markup, so titles can't inject links or mentions. */
function escapeSlack(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export type StalePR = {
  title: string
  number: number
  author: string
  repo: string
  url: string
  daysOpen: number
}

/**
 * Builds a Block Kit message for a stale PR alert, longest-waiting first.
 * Stale = open for 3 or more days with no reviews.
 */
export function buildStalePRBlocks(prs: StalePR[], appUrl: string): object[] {
  const listed = [...prs]
    .sort((a, b) => b.daysOpen - a.daysOpen)
    .slice(0, MAX_LISTED_PRS)
  const hidden = prs.length - listed.length

  return [
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: '⚠️ Stale PRs Need Attention',
      },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text:
          `*${prs.length} PR${prs.length !== 1 ? 's have' : ' has'}* been open for 3+ days with no reviews.` +
          (hidden > 0 ? ` Showing the ${listed.length} oldest.` : ''),
      },
    },
    { type: 'divider' },
    ...listed.map((pr) => ({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*<${pr.url}|#${pr.number} ${escapeSlack(pr.title.slice(0, MAX_TITLE_LENGTH))}>*\n${pr.repo} · opened by ${escapeSlack(pr.author)} · *${pr.daysOpen} days* open`,
      },
      accessory: {
        type: 'button',
        text: { type: 'plain_text', text: 'Review PR' },
        url: pr.url,
        action_id: `review_pr_${pr.repo}_${pr.number}`,
      },
    })),
    { type: 'divider' },
    {
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: `Sent by <${appUrl}|DevPulse>`,
        },
      ],
    },
  ]
}
