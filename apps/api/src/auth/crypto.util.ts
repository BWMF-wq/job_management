import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto'

const SCRYPT_KEY_LENGTH = 64

/** Hash a password with a random salt; format is `saltHex:hashHex`. */
export function hashPassword(password: string): string {
  const salt = randomBytes(16)
  const hash = scryptSync(password, salt, SCRYPT_KEY_LENGTH)
  return `${salt.toString('hex')}:${hash.toString('hex')}`
}

/** Verify a password against a stored `saltHex:hashHex` value. */
export function verifyPassword(password: string, stored: string): boolean {
  const [saltHex, hashHex] = stored.split(':')
  if (!saltHex || !hashHex) return false
  try {
    const expected = Buffer.from(hashHex, 'hex')
    const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length)
    return expected.length === actual.length && timingSafeEqual(expected, actual)
  } catch {
    return false
  }
}

function credentialKey(): Buffer {
  // AES-256 requires a 32-byte key. Derive one from the configured secret.
  const secret = process.env.CREDENTIAL_KEY ?? 'job-management-dev-credential-key'
  return scryptSync(secret, 'job-management-credential-salt', 32)
}

/** Encrypt a platform credential with AES-256-GCM; format is `iv:tag:ciphertext`. */
export function encryptCredential(plaintext: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', credentialKey(), iv)
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${iv.toString('hex')}:${tag.toString('hex')}:${ciphertext.toString('hex')}`
}

/** Decrypt a value produced by encryptCredential. */
export function decryptCredential(stored: string): string | null {
  const [ivHex, tagHex, ciphertextHex] = stored.split(':')
  if (!ivHex || !tagHex || !ciphertextHex) return null
  try {
    const decipher = createDecipheriv('aes-256-gcm', credentialKey(), Buffer.from(ivHex, 'hex'))
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'))
    return Buffer.concat([
      decipher.update(Buffer.from(ciphertextHex, 'hex')),
      decipher.final(),
    ]).toString('utf8')
  } catch {
    return null
  }
}

export function newToken(): string {
  return randomBytes(32).toString('hex')
}
