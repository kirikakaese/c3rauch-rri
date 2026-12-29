import {
  createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scrypt, timingSafeEqual,
} from 'node:crypto'

export const token = (bytes = 32) => randomBytes(bytes).toString('base64url')
export const sha256 = (s: string) => createHash('sha256').update(s).digest('base64url')

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export function base32(buf: Uint8Array) {
  let bits = 0, value = 0, out = ''
  for (const b of buf) {
    value = ((value << 8) | b) & 0xffff
    bits += 8
    while (bits >= 5) { bits -= 5; out += B32[(value >>> bits) & 31] }
  }
  return bits ? out + B32[(value << (5 - bits)) & 31] : out
}

export const totpStep = (ms = Date.now()) => Math.floor(ms / 30_000)
export function totp(secret: Uint8Array, step: number, digits = 6) {
  const msg = Buffer.alloc(8)
  msg.writeBigUInt64BE(BigInt(step))
  const mac = createHmac('sha1', secret).update(msg).digest()
  const n = mac.readUInt32BE(mac[mac.length - 1]! & 15) & 0x7fffffff
  return String(n % 10 ** digits).padStart(digits, '0')
}
/** Returns the matching time step (one step of drift each way), or null. */
export function matchTotp(secret: Uint8Array, code: string) {
  if (!/^\d{6}$/.test(code)) return null
  const now = totpStep()
  for (const step of [now, now - 1, now + 1])
    if (timingSafeEqual(Buffer.from(totp(secret, step)), Buffer.from(code))) return step
  return null
}

/** 80 random bits, so a plain fast hash is enough for storage. */
export const recoveryCode = () => base32(randomBytes(10)).match(/.{4}/g)!.join('-')
export const normalizeRecovery = (s: string) => s.toUpperCase().replace(/[^A-Z2-7]/g, '')

export function encrypt(key: Buffer, plain: Uint8Array, context: string) {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(context))
  const body = Buffer.concat([c.update(plain), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), body])
}
export function decrypt(key: Buffer, blob: Uint8Array, context: string) {
  const d = createDecipheriv('aes-256-gcm', key, blob.subarray(0, 12)).setAAD(Buffer.from(context))
  d.setAuthTag(blob.subarray(12, 28))
  return Buffer.concat([d.update(blob.subarray(28)), d.final()])
}

// Each hash takes 128 MB, so only two run at once and the queues are bounded.
// Signed-in people (`known`) wait in their own queue and go first, so a flood of anonymous sign-ins cannot keep them out.
let running = 0
const waiting: (() => void)[] = [], first: (() => void)[] = []
export class Busy extends Error {}
async function derive(password: string, salt: Buffer, known: boolean) {
  if (running >= 2) {
    const queue = known ? first : waiting
    if (queue.length >= 50) throw new Busy()
    await new Promise<void>(r => queue.push(r)) // the finishing hash hands over its slot
  } else running++
  try {
    return await new Promise<Buffer>((ok, fail) =>
      scrypt(password.normalize('NFKC'), salt, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 2 ** 28 },
        (e, k) => (e ? fail(e) : ok(k))))
  } finally {
    const next = first.shift() ?? waiting.shift()
    if (next) next()
    else running--
  }
}
export async function hashPassword(password: string, known = false) {
  const salt = randomBytes(16)
  return Buffer.concat([salt, await derive(password, salt, known)])
}
const DUMMY = randomBytes(48)
/** Does the same work when there is no hash, so timing does not reveal accounts. */
export async function checkPassword(password: string, stored: Uint8Array | null, known = false) {
  const s = Buffer.from(stored ?? DUMMY)
  const ok = timingSafeEqual(await derive(password, s.subarray(0, 16), known), s.subarray(16))
  return ok && stored !== null
}
