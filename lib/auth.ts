import { NextAuthOptions } from 'next-auth'
import type { Adapter, AdapterAccount } from 'next-auth/adapters'
import GithubProvider from 'next-auth/providers/github'
import { PrismaAdapter } from '@next-auth/prisma-adapter'
import { prisma } from '@/lib/prisma'
import { encryptToken } from '@/lib/token-crypto'
import { getGitHubAccessToken } from '@/lib/get-access-token'
import { getGitHubProfile } from '@/lib/github-user'

/**
 * Looks up the GitHub login for users with no stored username.
 * Returns null on failure so a GitHub problem never breaks the session.
 */
async function fetchAndStoreUsername(userId: string): Promise<string | null> {
  try {
    const profile = await getGitHubProfile(await getGitHubAccessToken(userId))
    await prisma.user.update({
      where: { id: userId },
      data: { username: profile.login },
    })
    return profile.login
  } catch (error) {
    console.error('Failed to look up GitHub username:', error)
    return null
  }
}

const baseAdapter = PrismaAdapter(prisma)

/**
 * Prisma adapter that encrypts the GitHub token before saving it.
 * Only fields the app uses are saved: GitHub can send ones the table has no
 * column for (such as refresh_token_expires_in), which would break sign-in.
 */
const adapter: Adapter = {
  ...baseAdapter,
  linkAccount: (account: AdapterAccount) =>
    baseAdapter.linkAccount!({
      userId: account.userId,
      type: account.type,
      provider: account.provider,
      providerAccountId: account.providerAccountId,
      access_token: account.access_token && encryptToken(account.access_token),
      token_type: account.token_type,
      scope: account.scope,
    }),
}

export const authOptions: NextAuthOptions = {
  adapter,
  providers: [
    GithubProvider({
      clientId: process.env.GITHUB_CLIENT_ID!,
      clientSecret: process.env.GITHUB_CLIENT_SECRET!,
      authorization: {
        params: {
          scope: 'read:user user:email read:org repo',
        },
      },
      // NextAuth's default mapping, plus the GitHub login
      profile(profile) {
        return {
          id: profile.id.toString(),
          name: profile.name ?? profile.login,
          email: profile.email,
          image: profile.avatar_url,
          username: profile.login,
        }
      },
    }),
  ],
  session: {
    strategy: 'database',
  },
  callbacks: {
    async session({ session, user }) {
      if (session.user) {
        session.user.id = user.id
        session.user.username =
          (user as { username?: string | null }).username ??
          (await fetchAndStoreUsername(user.id)) ??
          undefined
      }
      return session
    },
  },
  events: {
    // The adapter only saves the token the first time an account is linked.
    // Refresh it on every sign-in so revoked tokens and new scopes recover.
    async signIn({ user, account, profile }) {
      if (account?.provider !== 'github') return

      await prisma.account.updateMany({
        where: {
          provider: account.provider,
          providerAccountId: account.providerAccountId,
        },
        data: {
          access_token: account.access_token && encryptToken(account.access_token),
          scope: account.scope,
        },
      })

      // `profile` is what the provider's profile() above returned
      const { username, name, image } = (profile ?? {}) as {
        username?: string
        name?: string
        image?: string
      }
      if (username) {
        await prisma.user.update({
          where: { id: user.id },
          data: { username, name, image },
        })
      }
    },
  },
  pages: {
    signIn: '/login',
    error: '/login',
  },
}