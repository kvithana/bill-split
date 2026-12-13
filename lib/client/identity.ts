import type { Person } from "@/lib/types"

/**
 * "Who am I on this bill?" — remembered per bill on this device so returning to a shared
 * link drops you straight back in. Reads the key older versions wrote, too.
 */

const key = (receiptId: string) => `split-identity-${receiptId}`
const NAME_HINT_KEY = "split-last-name"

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

/** The name this device last joined a bill with — a good default for the next one. */
export function getNameHint(): string {
  return storage()?.getItem(NAME_HINT_KEY) ?? ""
}
