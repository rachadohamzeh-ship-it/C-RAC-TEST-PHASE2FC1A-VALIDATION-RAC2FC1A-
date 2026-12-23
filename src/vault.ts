// Encryption of private notes. A random key encrypts the notes; the secret code only encrypts that key,
// so changing the code leaves the notes alone. Without the code there is no way back to the text.
import { normalize } from './engine'

export interface Vault { id: string; salt: string; rounds: number; key: string }
type Bytes = Uint8Array<ArrayBuffer>
const ROUNDS = 600_000
export const canEncrypt = () => !!globalThis.crypto?.subtle
const pack = (b: Bytes) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s) }
const unpack = (s: string): Bytes => Uint8Array.from(atob(s), c => c.charCodeAt(0))
const random = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n))
const text = (s: string) => new TextEncoder().encode(s) as Bytes

/** ١٢٣٤ is the same code as 1234 */
export const cleanCode = (s: string) => normalize(s).replace(/\s/g, '')

async function lock(key: CryptoKey, data: Bytes, about: string): Promise<string> {
  const iv = random(12), out = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: text(about) }, key, data)), all = new Uint8Array(12 + out.length)
  all.set(iv); all.set(out, 12)
  return pack(all)
}
async function unlock(key: CryptoKey, secret: string, about: string): Promise<Bytes> {
  const all = unpack(secret)
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12), additionalData: text(about) }, key, all.slice(12)))
}
async function fromCode(code: string, salt: string, rounds: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', text(cleanCode(code)), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: unpack(salt), iterations: rounds }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
const load = (raw: Bytes) => crypto.subtle.importKey('raw', raw, 'AES-GCM', true, ['encrypt', 'decrypt'])

async function wrap(id: string, raw: Bytes, code: string): Promise<Vault> {
  const salt = pack(random(16))
  return { id, salt, rounds: ROUNDS, key: await lock(await fromCode(code, salt, ROUNDS), raw, id) }
}
export async function makeVault(code: string): Promise<{ vault: Vault; key: CryptoKey }> {
  const raw = random(32)
  return { vault: await wrap(pack(random(12)), raw, code), key: await load(raw) }
}
/** null for a wrong code */
export async function openVault(vault: Vault, code: string): Promise<CryptoKey | null> {
  const by = await fromCode(code, vault.salt, vault.rounds)
  try { return await load(await unlock(by, vault.key, vault.id)) } catch { return null }
}
export const changeCode = async (vault: Vault, key: CryptoKey, code: string) => wrap(vault.id, new Uint8Array(await crypto.subtle.exportKey('raw', key)), code)
export const seal = (key: CryptoKey, id: string, data: unknown) => lock(key, text(JSON.stringify(data)), id)
export const unseal = async (key: CryptoKey, id: string, secret: string): Promise<unknown> => JSON.parse(new TextDecoder().decode(await unlock(key, secret, id)))

export function cleanVault(x: unknown): Vault | null {
  const v = x as Vault | null
  return v && typeof v === 'object' && [v.id, v.salt, v.key].every(s => typeof s === 'string' && s) && Number.isInteger(v.rounds) && v.rounds >= 1000 && v.rounds <= 5_000_000 ? { id: v.id, salt: v.salt, rounds: v.rounds, key: v.key } : null
}
