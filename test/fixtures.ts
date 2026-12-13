import type { Person, Receipt, ReceiptAdjustment, ReceiptLineItem } from "@/lib/types"

export const alex: Person = { id: "p-alex", name: "Alex" }
export const sam: Person = { id: "p-sam", name: "Sam" }
export const jo: Person = { id: "p-jo", name: "Jo" }

export function item(
  id: string,
  totalPriceInCents: number,
  opts: Partial<ReceiptLineItem> = {}
): ReceiptLineItem {
  return {
    id,
    name: opts.name ?? id,
    quantity: opts.quantity ?? 1,
    totalPriceInCents,
    splitting: opts.splitting ?? { method: "units", portions: [] },
  }
}

export function adjustment(
  id: string,
  amountInCents: number,
  splitting: ReceiptAdjustment["splitting"] = { method: "proportional" }
): ReceiptAdjustment {
  return { id, name: id, amountInCents, splitting }
}

export function bill(overrides: Partial<Receipt> = {}): Receipt {
  return {
    id: "bill-1",
    createdAt: "2026-12-01T10:00:00.000Z",
    billName: "Friday dinner",
    imageUrl: "",
    metadata: { businessName: "Trattoria", totalInCents: 0 },
    people: [],
    lineItems: [],
    adjustments: [],
    ownerId: "owner-device-1234",
    hash: "",
    ...overrides,
  }
}

/** Deterministic PRNG (mulberry32) for property-style tests without extra deps. */
export function rng(seed: number) {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)],
    chance: (p: number) => next() < p,
  }
}
