import type { Person } from "@/lib/types"

/**
 * "Who am I on this bill?" — remembered per bill on this device so returning to a shared
 * link drops you straight back in. Reads the key older versions wrote, too.
 */

const key = (receiptId: string) => `split-identity-${receiptId}`
const NAME_HINT_KEY = "split-last-name"
const MY_NAME_KEY = "split-my-name"

function storage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null
  } catch {
    return null
  }
}

export function getIdentity(receiptId: string): string | null {
  const raw = storage()?.getItem(key(receiptId))
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<Person> | string
    if (typeof parsed === "string") return parsed
    return typeof parsed?.id === "string" ? parsed.id : null
  } catch {
    return raw
  }
}

export function setIdentity(receiptId: string, person: Person | null): void {
  const s = storage()
  if (!s) return
  if (!person) {
    s.removeItem(key(receiptId))
    return
  }
  s.setItem(key(receiptId), JSON.stringify({ id: person.id, name: person.name }))
  s.setItem(NAME_HINT_KEY, person.name)
}

/** Your saved name, or else the name this device last joined a bill with. */
export function getNameHint(): string {
  return getMyName() || (storage()?.getItem(NAME_HINT_KEY) ?? "")
}

/** The name you've saved on this device. New bills start with you on them. */
export function getMyName(): string {
  return storage()?.getItem(MY_NAME_KEY) ?? ""
}

export function setMyName(name: string): void {
  const s = storage()
  if (!s) return
  const trimmed = name.trim().slice(0, 60)
  if (trimmed) s.setItem(MY_NAME_KEY, trimmed)
  else s.removeItem(MY_NAME_KEY)
}
