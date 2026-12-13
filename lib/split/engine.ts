import type { Receipt, ReceiptAdjustment, ReceiptLineItem } from "@/lib/types"
import { allocate } from "./allocate"
import { DEFAULT_ADJUSTMENT_METHOD, DEFAULT_ITEM_METHOD } from "./normalize"

/**
 * The split engine: given a (normalized) bill, work out to the cent what every person owes
 * and what is still unclaimed. One invariant holds for every bill, and the tests enforce it:
 *
 *     sum(person totals) + unallocated total === bill total
 *
 * Nothing is ever rounded away and nothing is double-charged.
 */

const UNALLOCATED = "\u0000unallocated"

export type AllocationStatus = "empty" | "unclaimed" | "partial" | "complete"

export type Allocation = {
  id: string
  kind: "item" | "adjustment"
  name: string
  method: string
  totalInCents: number
  /** Cents per person; only people with a non-zero amount appear. */
  byPerson: Record<string, number>
  unallocatedInCents: number
  status: AllocationStatus
  /** Units claimed / quantity, for line items split by units. */
  units?: { claimed: number; quantity: number }
  /** Exact amounts that no longer fit the price (e.g. the price was edited down). */
  overAllocated?: boolean
}

export type PersonLine = {
  id: string
  kind: "item" | "adjustment"
  name: string
  amountInCents: number
  /** e.g. "1 of 3", "1/2 share" — for breakdowns. */
  detail?: string
}

export type PersonSplit = {
  personId: string
  name: string
  itemsInCents: number
  adjustmentsInCents: number
  totalInCents: number
  lines: PersonLine[]
}

export type SplitResult = {
  itemsTotalInCents: number
  adjustmentsTotalInCents: number
  totalInCents: number
  allocations: Allocation[]
  people: PersonSplit[]
  unallocated: { totalInCents: number; lines: PersonLine[] }
  allocatedInCents: number
  isFullyAllocated: boolean
}

function statusFor(total: number, unallocated: number): AllocationStatus {
  if (total === 0) return "empty"
  if (unallocated === 0) return "complete"
  if (unallocated === total) return "unclaimed"
  return "partial"
}

function toAllocation(
  base: Omit<Allocation, "byPerson" | "unallocatedInCents" | "status">,
  parts: Map<string, number>
): Allocation {
  const byPerson: Record<string, number> = {}
  let unallocated = 0
  for (const [key, cents] of parts) {
    if (key === UNALLOCATED) unallocated += cents
    else if (cents !== 0) byPerson[key] = (byPerson[key] ?? 0) + cents
  }
  return { ...base, byPerson, unallocatedInCents: unallocated, status: statusFor(base.totalInCents, unallocated) }
}

/**
 * Exact amounts: everyone pays what was typed, the remainder is unallocated. If the amounts
 * no longer fit (sign mismatch, or they add up to more than the price) we fall back to using
 * them as weights so the invariant still holds, and flag it.
 */
function allocateExact(
  total: number,
  amounts: { personId: string; amountInCents: number }[]
): { parts: Map<string, number>; overAllocated: boolean } {
  const sum = amounts.reduce((s, a) => s + a.amountInCents, 0)
  const fits =
    amounts.every((a) => Math.sign(a.amountInCents) === Math.sign(total)) && Math.abs(sum) <= Math.abs(total)

  if (fits) {
    const parts = new Map<string, number>()
    for (const a of amounts) parts.set(a.personId, (parts.get(a.personId) ?? 0) + a.amountInCents)
    parts.set(UNALLOCATED, total - sum)
    return { parts, overAllocated: false }
  }

  const weights = amounts.map((a) => ({ key: a.personId, weight: Math.abs(a.amountInCents) }))
  const parts = allocate(total, weights.length ? weights : [{ key: UNALLOCATED, weight: 1 }])
  if (!weights.some((w) => w.weight > 0)) parts.set(UNALLOCATED, total)
  return { parts, overAllocated: amounts.length > 0 }
}

export function allocateLineItem(item: ReceiptLineItem): Allocation {
  const method = item.splitting?.method ?? DEFAULT_ITEM_METHOD
  const total = item.totalPriceInCents
  const base = { id: item.id, kind: "item" as const, name: item.name, method, totalInCents: total }

  if (method === "exact") {
    const { parts, overAllocated } = allocateExact(total, item.splitting?.amounts ?? [])
    return { ...toAllocation(base, parts), ...(overAllocated ? { overAllocated } : {}) }
  }

  const portions = item.splitting?.portions ?? []
  const claimed = portions.reduce((s, p) => s + p.portions, 0)

  if (method === "shares") {
    const parts = claimed > 0
      ? allocate(total, portions.map((p) => ({ key: p.personId, weight: p.portions })))
      : new Map([[UNALLOCATED, total]])
    return toAllocation(base, parts)
  }

  // units: denominator is the quantity, but never less than what was claimed so three people
  // each claiming "1" of a single shared dish split it three ways instead of paying triple.
  const quantity = item.quantity > 0 ? item.quantity : 1
  const denominator = Math.max(quantity, claimed)
  const parts = allocate(total, [
    ...portions.map((p) => ({ key: p.personId, weight: p.portions })),
    { key: UNALLOCATED, weight: denominator - claimed },
  ])
  return { ...toAllocation(base, parts), units: { claimed, quantity } }
}

export function allocateAdjustment(
  adjustment: ReceiptAdjustment,
  personIds: string[],
  itemSubtotals: Map<string, number>,
  unallocatedItemsInCents: number
): Allocation {
  const method = adjustment.splitting.method ?? DEFAULT_ADJUSTMENT_METHOD
  const total = adjustment.amountInCents
  const base = { id: adjustment.id, kind: "adjustment" as const, name: adjustment.name, method, totalInCents: total }

  if (method === "exact") {
    const { parts, overAllocated } = allocateExact(total, adjustment.splitting.amounts ?? [])
    return { ...toAllocation(base, parts), ...(overAllocated ? { overAllocated } : {}) }
  }

  if (method === "shares") {
    const portions = adjustment.splitting.portions ?? []
    const parts = portions.length
      ? allocate(total, portions.map((p) => ({ key: p.personId, weight: p.portions })))
      : new Map([[UNALLOCATED, total]])
    return toAllocation(base, parts)
  }

  if (personIds.length === 0) return toAllocation(base, new Map([[UNALLOCATED, total]]))

  if (method === "equal") {
    return toAllocation(base, allocate(total, personIds.map((key) => ({ key, weight: 1 }))))
  }

  // proportional: in line with each person's items. Money for unclaimed items carries its
  // share of the adjustment into "unallocated", so the gap is explained rather than hidden.
  const weights = personIds.map((key) => ({ key, weight: Math.max(0, itemSubtotals.get(key) ?? 0) }))
  weights.push({ key: UNALLOCATED, weight: Math.max(0, unallocatedItemsInCents) })
  const weightSum = weights.reduce((s, w) => s + w.weight, 0)
  if (weightSum === 0) {
    // Nothing to be proportional to (no priced items) — fall back to an even split.
    return toAllocation(base, allocate(total, personIds.map((key) => ({ key, weight: 1 }))))
  }
  return toAllocation(base, allocate(total, weights))
}

function lineDetail(allocation: Allocation, personId: string, receipt: Receipt): string | undefined {
  if (allocation.kind === "item") {
    const item = receipt.lineItems.find((i) => i.id === allocation.id)
    const method = item?.splitting?.method ?? DEFAULT_ITEM_METHOD
    if (!item || method === "exact") return undefined
    const mine = item.splitting?.portions.find((p) => p.personId === personId)?.portions ?? 0
    if (method === "units") {
      if (item.quantity === 1 && allocation.units && allocation.units.claimed > 1) {
        return `shared ${allocation.units.claimed} ways`
      }
      return item.quantity > 1 || mine > 1 ? `${mine} of ${Math.max(item.quantity, allocation.units?.claimed ?? 0)}` : undefined
    }
    const claimants = item.splitting?.portions.length ?? 0
    const sum = item.splitting?.portions.reduce((s, p) => s + p.portions, 0) ?? 0
    if (claimants <= 1) return undefined
    return mine === 1 && sum === claimants ? `shared ${claimants} ways` : `${mine}/${sum} share`
  }
  return allocation.method === "proportional"
    ? "proportional"
    : allocation.method === "equal"
      ? "split evenly"
      : undefined
}

export function computeSplit(receipt: Receipt): SplitResult {
  const personIds = receipt.people.map((p) => p.id)
  const itemAllocations = receipt.lineItems.map(allocateLineItem)

  const itemSubtotals = new Map<string, number>()
  let unallocatedItems = 0
  for (const a of itemAllocations) {
    unallocatedItems += a.unallocatedInCents
    for (const [personId, cents] of Object.entries(a.byPerson)) {
      itemSubtotals.set(personId, (itemSubtotals.get(personId) ?? 0) + cents)
    }
  }

  const adjustmentAllocations = receipt.adjustments.map((adj) =>
    allocateAdjustment(adj, personIds, itemSubtotals, unallocatedItems)
  )
  const allocations = [...itemAllocations, ...adjustmentAllocations]

  const people: PersonSplit[] = receipt.people.map((person) => {
    const lines: PersonLine[] = []
    let items = 0
    let adjustments = 0
    for (const a of allocations) {
      const cents = a.byPerson[person.id]
      if (!cents) continue
      if (a.kind === "item") items += cents
      else adjustments += cents
      lines.push({ id: a.id, kind: a.kind, name: a.name, amountInCents: cents, detail: lineDetail(a, person.id, receipt) })
    }
    return {
      personId: person.id,
      name: person.name,
      itemsInCents: items,
      adjustmentsInCents: adjustments,
      totalInCents: items + adjustments,
      lines,
    }
  })

  const unallocatedLines: PersonLine[] = allocations
    .filter((a) => a.unallocatedInCents !== 0)
    .map((a) => ({
      id: a.id,
      kind: a.kind,
      name: a.name,
      amountInCents: a.unallocatedInCents,
      detail:
        a.units && a.units.claimed > 0
          ? `${Math.max(0, a.units.quantity - a.units.claimed)} of ${a.units.quantity} unclaimed`
          : a.status === "partial"
            ? "partly claimed"
            : undefined,
    }))
  const unallocatedTotal = unallocatedLines.reduce((s, l) => s + l.amountInCents, 0)

  const itemsTotal = receipt.lineItems.reduce((s, i) => s + i.totalPriceInCents, 0)
  const adjustmentsTotal = receipt.adjustments.reduce((s, a) => s + a.amountInCents, 0)
  const total = itemsTotal + adjustmentsTotal

  return {
    itemsTotalInCents: itemsTotal,
    adjustmentsTotalInCents: adjustmentsTotal,
    totalInCents: total,
    allocations,
    people,
    unallocated: { totalInCents: unallocatedTotal, lines: unallocatedLines },
    allocatedInCents: total - unallocatedTotal,
    isFullyAllocated: unallocatedLines.length === 0,
  }
}

export function personTotal(result: SplitResult, personId: string): number {
  return result.people.find((p) => p.personId === personId)?.totalInCents ?? 0
}

export function allocationFor(result: SplitResult, id: string): Allocation | undefined {
  return result.allocations.find((a) => a.id === id)
}
