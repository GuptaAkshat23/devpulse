import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'crypto'

const PREFIX = 'enc:v1:'

/** The stored token is missing or can't be decrypted; the user must reconnect. */
export class TokenUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TokenUnavailableError'
  }
}

/** Key derived from NEXTAUTH_SECRET. Changing that secret invalidates stored tokens. */
function getKey(): Buffer {
  const secret = process.env.NEXTAUTH_SECRET
  if (!secret) throw new Error('NEXTAUTH_SECRET is required to store tokens')
  return Buffer.from(hkdfSync('sha256', secret, '', 'devpulse token encryption', 32))
}

/** Encrypts a token with AES-256-GCM for storage in the database. */
export function encryptToken(token: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', getKey(), iv)
  const data = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()])
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64')
}

/** Tokens saved before encryption was added have no prefix and are returned as is. */
export function decryptToken(stored: string): string {
  if (!stored.startsWith(PREFIX)) return stored

  const key = getKey()
  try {
    const raw = Buffer.from(stored.slice(PREFIX.length), 'base64')
    const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12), {
      authTagLength: 16,
    })
    decipher.setAuthTag(raw.subarray(12, 28))
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8')
  } catch {
    throw new TokenUnavailableError('Stored token could not be decrypted')
  }
}
