import type {
  AdjustmentSplitMethod,
  ExactAmount,
  LineItemSplitMethod,
  Person,
  PersonPortion,
  Receipt,
  ReceiptAdjustment,
  ReceiptLineItem,
} from "@/lib/types"

/** Pseudo-person older bills stored inside `portions`. Unallocated money is now derived. */
export const LEGACY_UNALLOCATED_ID = "system:unallocated"

export const DEFAULT_ITEM_METHOD: LineItemSplitMethod = "units"
export const DEFAULT_ADJUSTMENT_METHOD: AdjustmentSplitMethod = "proportional"

type Loose = Record<string, unknown>

const isObject = (v: unknown): v is Loose => typeof v === "object" && v !== null
const str = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback)
const int = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null

export function normalizePeople(raw: unknown): Person[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const people: Person[] = []
  for (const entry of raw) {
    if (!isObject(entry)) continue
    const id = str(entry.id)
    if (!id || id === "undefined" || id === LEGACY_UNALLOCATED_ID || seen.has(id)) continue
    seen.add(id)
    const person: Person = { id, name: str(entry.name).trim() || "Guest" }
    const payment = entry.payment
    if (isObject(payment) && int(payment.amountInCents) !== null && typeof payment.at === "string") {
      person.payment = { amountInCents: int(payment.amountInCents)!, at: payment.at }
    }
    people.push(person)
  }
  return people
}

/** Keep valid portions for known people, merging duplicates. */
export function normalizePortions(raw: unknown, peopleIds: ReadonlySet<string>): PersonPortion[] {
  if (!Array.isArray(raw)) return []
  const merged = new Map<string, number>()
  for (const entry of raw) {
    if (!isObject(entry)) continue
    const personId = str(entry.personId)
    const portions = entry.portions
    if (!peopleIds.has(personId)) continue
    if (typeof portions !== "number" || !Number.isInteger(portions) || portions <= 0) continue
    merged.set(personId, (merged.get(personId) ?? 0) + portions)
  }
  return [...merged].map(([personId, portions]) => ({ personId, portions }))
}

export function normalizeAmounts(raw: unknown, peopleIds: ReadonlySet<string>): ExactAmount[] {
  if (!Array.isArray(raw)) return []
  const merged = new Map<string, number>()
  for (const entry of raw) {
    if (!isObject(entry)) continue
    const personId = str(entry.personId)
    const amount = entry.amountInCents
    if (!peopleIds.has(personId)) continue
    if (typeof amount !== "number" || !Number.isInteger(amount) || amount === 0) continue
    merged.set(personId, (merged.get(personId) ?? 0) + amount)
  }
  return [...merged].map(([personId, amountInCents]) => ({ personId, amountInCents }))
}

export function normalizeQuantity(raw: unknown): number {
  return typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : 1
}

export function normalizeLineItem(raw: unknown, peopleIds: ReadonlySet<string>): ReceiptLineItem | null {
  if (!isObject(raw)) return null
  const id = str(raw.id)
  if (!id) return null
  const splitting = isObject(raw.splitting) ? raw.splitting : {}
  const rawMethod = str(splitting.method)
  const method: LineItemSplitMethod =
    rawMethod === "shares" || rawMethod === "exact" ? rawMethod : DEFAULT_ITEM_METHOD

  return {
    id,
    name: str(raw.name),
    quantity: normalizeQuantity(raw.quantity),
    totalPriceInCents: int(raw.totalPriceInCents) ?? 0,
    splitting:
      method === "exact"
        ? { method, portions: [], amounts: normalizeAmounts(splitting.amounts, peopleIds) }
        : { method, portions: normalizePortions(splitting.portions, peopleIds) },
  }
}

export function normalizeAdjustment(
  raw: unknown,
  peopleIds: ReadonlySet<string>
): ReceiptAdjustment | null {
  if (!isObject(raw)) return null
  const id = str(raw.id)
  if (!id) return null
  const splitting = isObject(raw.splitting) ? raw.splitting : {}
  const rawMethod = str(splitting.method)
  const method: AdjustmentSplitMethod =
    rawMethod === "manual" || rawMethod === "shares"
      ? "shares"
      : rawMethod === "equal" || rawMethod === "exact"
        ? rawMethod
        : DEFAULT_ADJUSTMENT_METHOD

  const adjustment: ReceiptAdjustment = {
    id,
    name: str(raw.name),
    amountInCents: int(raw.amountInCents) ?? 0,
    splitting: { method },
  }
  if (method === "shares") adjustment.splitting.portions = normalizePortions(splitting.portions, peopleIds)
  if (method === "exact") adjustment.splitting.amounts = normalizeAmounts(splitting.amounts, peopleIds)
  return adjustment
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>()
  return items.filter((item) => (seen.has(item.id) ? false : (seen.add(item.id), true)))
}

/**
 * Upgrade any stored or client-sent bill to the current shape and drop everything that
 * would make the maths lie: claims by people no longer on the bill, fractional or negative
 * portions, the legacy "unallocated" pseudo-person, a payer who has left.
 */
export function normalizeReceipt<T extends Receipt>(receipt: T): T {
  const people = normalizePeople(receipt.people)
  const peopleIds = new Set(people.map((p) => p.id))

  const lineItems = dedupeById(
    (Array.isArray(receipt.lineItems) ? receipt.lineItems : [])
      .map((item) => normalizeLineItem(item, peopleIds))
      .filter((item): item is ReceiptLineItem => item !== null)
  )
  const adjustments = dedupeById(
    (Array.isArray(receipt.adjustments) ? receipt.adjustments : [])
      .map((adj) => normalizeAdjustment(adj, peopleIds))
      .filter((adj): adj is ReceiptAdjustment => adj !== null)
  )

  const rawMetadata: Loose = isObject(receipt.metadata) ? receipt.metadata : {}
  const metadata: Receipt["metadata"] = {
    totalInCents: int(rawMetadata.totalInCents) ?? 0,
  }
  if (typeof rawMetadata.businessName === "string") metadata.businessName = rawMetadata.businessName
  if (typeof rawMetadata.dateAsISOString === "string")
    metadata.dateAsISOString = rawMetadata.dateAsISOString
  if (typeof rawMetadata.paidBy === "string" && peopleIds.has(rawMetadata.paidBy))
    metadata.paidBy = rawMetadata.paidBy
  const code = (v: unknown) => (typeof v === "string" && /^[A-Z]{3}$/.test(v) ? v : undefined)
  const currency = code(rawMetadata.currency)
  if (currency) {
    metadata.currency = currency
    const conv: Loose = isObject(rawMetadata.conversion) ? rawMetadata.conversion : {}
    const home = code(conv.currency)
    const total = int(conv.totalInCents)
    if (home && home !== currency && total !== null && total > 0) metadata.conversion = { currency: home, totalInCents: total }
  }

  return {
    ...receipt,
    people,
    lineItems,
    adjustments,
    metadata,
    hash: typeof receipt.hash === "string" ? receipt.hash : "",
  }
}

/** Trimmed, case-insensitive key for comparing display names. */
export function personNameKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase()
}

export function findPersonByName(people: Person[], name: string): Person | undefined {
  const key = personNameKey(name)
  if (!key) return undefined
  return people.find((p) => personNameKey(p.name) === key)
}
