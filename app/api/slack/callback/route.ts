import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { encryptToken } from '@/lib/token-crypto'
import { NextRequest, NextResponse } from 'next/server'
import { SLACK_STATE_COOKIE, slackStateCookieOptions } from '@/lib/slack-oauth'

/**
 * GET /api/slack/callback?code=...
 * Slack redirects here after user approves.
 * We exchange the code for a bot token and store it.
 */
export async function GET(req: NextRequest) {
  const res = await handleCallback(req)
  // The state is single use, whatever the outcome
  res.cookies.set(SLACK_STATE_COOKIE, '', { ...slackStateCookieOptions, maxAge: 0 })
  return res
}

async function handleCallback(req: NextRequest): Promise<NextResponse> {
  const session = await getServerSession(authOptions)
  if (!session?.user?.id) {
    return NextResponse.redirect(new URL('/login', req.url))
  }

  const state = req.nextUrl.searchParams.get('state')
  const expectedState = req.cookies.get(SLACK_STATE_COOKIE)?.value
  if (!state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(
      new URL('/dashboard/settings?error=slack_auth', req.url)
    )
  }

  const code = req.nextUrl.searchParams.get('code')
  if (!code) {
    return NextResponse.redirect(
      new URL('/dashboard/settings?error=no_code', req.url)
    )
  }

  try {
    // Exchange code for access token
    const tokenRes = await fetch('https://slack.com/api/oauth.v2.access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: process.env.SLACK_CLIENT_ID!,
        client_secret: process.env.SLACK_CLIENT_SECRET!,
        code,
        redirect_uri: process.env.SLACK_REDIRECT_URI!,
      }),
    })

    const tokenData = await tokenRes.json()

    if (!tokenData.ok) {
      console.error('Slack OAuth error:', tokenData.error)
      return NextResponse.redirect(
        new URL('/dashboard/settings?error=slack_auth', req.url)
      )
    }

    // Store the bot token, encrypted, in DB
    const botToken = encryptToken(tokenData.access_token)
    await prisma.slackIntegration.upsert({
      where: { userId: session.user.id },
      update: {
        teamId: tokenData.team.id,
        teamName: tokenData.team.name,
        botToken,
      },
      create: {
        userId: session.user.id,
        teamId: tokenData.team.id,
        teamName: tokenData.team.name,
        botToken,
      },
    })

    return NextResponse.redirect(
      new URL('/dashboard/settings?success=slack_connected', req.url)
    )
  } catch (error) {
    console.error('Slack callback error:', error)
    return NextResponse.redirect(
      new URL('/dashboard/settings?error=slack_error', req.url)
    )
  }
}