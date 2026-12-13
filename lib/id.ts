import { customAlphabet } from "nanoid"

const alphabet = "0123456789abcdefghijklmnopqrstuvwxyz"
const shortId = customAlphabet(alphabet, 16)
const secret = customAlphabet(alphabet, 22)

/** Ids for bills, people and lines. */
export function generateId(): string {
  return shortId()
}

/** Share keys are bearer secrets (anyone holding one can edit the bill): ~113 bits. */
export function generateShareKey(): string {
  return secret()
}

/** Device ids and share keys come from clients; only accept plain tokens. */
export function isValidToken(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(value)
}
