import { getServerSession } from 'next-auth'
import { z } from 'zod'
import { authOptions } from '@/lib/auth'
import { apiErrorResponse } from '@/lib/api-response'
import { prisma } from '@/lib/prisma'
import { decryptToken } from '@/lib/token-crypto'
import { NextRequest, NextResponse } from 'next/server'

const bodySchema = z.object({
  channel: z
    .string()
    .trim()
    .toLowerCase()
    .transform((name) => name.replace(/^#/, ''))
    .pipe(z.string().regex(/^[\p{L}\p{N}_-]{1,80}$/u)),
})

/** PATCH /api/slack/settings — choose the channel alerts are sent to. */
export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const body = bodySchema.safeParse(await req.json().catch(() => null))
  if (!body.success) {
    return NextResponse.json({ error: 'Enter a valid channel name' }, { status: 400 })
  }

  try {
    const { count } = await prisma.slackIntegration.updateMany({
      where: { userId: session.user.id },
      data: { channelName: body.data.channel },
    })
    if (count === 0) {
      return NextResponse.json({ error: 'Slack is not connected' }, { status: 404 })
    }
    return NextResponse.json({ channelName: body.data.channel })
  } catch (error) {
    return apiErrorResponse(error, 'Failed to save channel')
  }
}

/** DELETE /api/slack/settings — revoke the bot token and disconnect Slack. */
export async function DELETE() {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const where = { userId: session.user.id }
    const integration = await prisma.slackIntegration.findUnique({ where })
    if (integration) {
      try {
        await fetch('https://slack.com/api/auth.revoke', {
          method: 'POST',
          headers: { Authorization: `Bearer ${decryptToken(integration.botToken)}` },
        })
      } catch (error) {
        // Still disconnect locally if Slack can't be reached
        console.error('Failed to revoke Slack token:', error)
      }
      await prisma.slackIntegration.deleteMany({ where })
    }
    return NextResponse.json({ connected: false })
  } catch (error) {
    return apiErrorResponse(error, 'Failed to disconnect Slack')
  }
}
