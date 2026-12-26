import { DefaultSession } from 'next-auth'

declare module 'next-auth' {
  interface Session {
    user: {
      id: string
      username?: string // missing if the GitHub lookup failed
    } & DefaultSession['user']
  }
}