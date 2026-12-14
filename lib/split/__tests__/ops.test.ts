import { describe, expect, it } from "vitest"
import { applyOp, applyOps, OpSchema, type Op, type OpContext } from "../ops"
import { computeSplit, personTotal } from "../engine"
import type { Receipt } from "@/lib/types"
import { adjustment, alex, bill, item, jo, sam } from "@/test/fixtures"

const owner: OpContext = { role: "owner", now: "2026-12-13T09:00:00.000Z" }
const guest: OpContext = { role: "guest", now: "2026-12-13T09:00:00.000Z" }

function ok(receipt: Receipt, op: Op, ctx = owner): Receipt {
  const result = applyOp(receipt, op, ctx)
  if (!result.ok) throw new Error(`expected ok, got ${result.error.code}: ${result.error.message}`)
  return result.receipt
}

function err(receipt: Receipt, op: Op, ctx = owner) {
  const result = applyOp(receipt, op, ctx)
  if (result.ok) throw new Error("expected an error")
  return result.error
}

const base = () =>
  bill({
    people: [alex, sam],
    lineItems: [item("pizza", 2400), item("beer", 3000, { quantity: 3 })],
    adjustments: [adjustment("tip", 540)],
  })

describe("people", () => {
  it("adds a person with a trimmed name", () => {
    const next = ok(base(), { type: "person.add", person: { id: "p-jo", name: "  Jo   Smith " } })
    expect(next.people.at(-1)).toEqual({ id: "p-jo", name: "Jo Smith" })
  })

  it("rejects a name already on the bill, case-insensitively", () => {
    expect(err(base(), { type: "person.add", person: { id: "x", name: "ALEX" } }).code).toBe("duplicate-name")
  })

  it("rejects empty names", () => {
    expect(err(base(), { type: "person.add", person: { id: "x", name: "   " } }).code).toBe("invalid")
  })

  it("is idempotent when the same add is retried", () => {
    const once = ok(base(), { type: "person.add", person: jo })
    expect(ok(once, { type: "person.add", person: jo }).people).toHaveLength(3)
  })

  it("renames, but not onto someone else's name", () => {
    expect(ok(base(), { type: "person.rename", personId: alex.id, name: "Alexandra" }).people[0].name).toBe("Alexandra")
    expect(ok(base(), { type: "person.rename", personId: alex.id, name: "alex" }).people[0].name).toBe("alex")
    expect(err(base(), { type: "person.rename", personId: alex.id, name: "sam" }).code).toBe("duplicate-name")
  })

  it("removing a person releases their claims and clears them as payer", () => {
    let r = ok(base(), { type: "item.claim", itemId: "pizza", personId: alex.id, portions: 1 })
    r = ok(r, { type: "bill.setPayer", personId: alex.id })
    r = ok(r, { type: "person.remove", personId: alex.id })
    expect(r.people.map((p) => p.id)).toEqual([sam.id])
    expect(r.lineItems[0].splitting?.portions).toEqual([])
    expect(r.metadata.paidBy).toBeUndefined()
  })

  it("only the owner can remove people", () => {
    expect(err(base(), { type: "person.remove", personId: alex.id }, guest).code).toBe("forbidden")
  })
})

describe("claiming items", () => {
  it("sets an absolute number of units, so concurrent claims by different people both land", () => {
    // Two guests claim at the same time against the same starting bill; the server applies
    // both ops in sequence. Neither overwrites the other.
    const r = applyOps(
      base(),
      [
        { type: "item.claim", itemId: "beer", personId: alex.id, portions: 1 },
        { type: "item.claim", itemId: "beer", personId: sam.id, portions: 2 },
      ],
      guest
    )
    expect(r.ok && r.receipt.lineItems[1].splitting?.portions).toEqual([
      { personId: alex.id, portions: 1 },
      { personId: sam.id, portions: 2 },
    ])
  })

  it("re-applying the same claim is a no-op (safe to retry)", () => {
    const once = ok(base(), { type: "item.claim", itemId: "beer", personId: alex.id, portions: 2 }, guest)
    const twice = ok(once, { type: "item.claim", itemId: "beer", personId: alex.id, portions: 2 }, guest)
    expect(twice.lineItems).toEqual(once.lineItems)
  })

  it("claiming 0 unclaims", () => {
    const claimed = ok(base(), { type: "item.claim", itemId: "pizza", personId: alex.id, portions: 1 })
    const unclaimed = ok(claimed, { type: "item.claim", itemId: "pizza", personId: alex.id, portions: 0 })
    expect(unclaimed.lineItems[0].splitting?.portions).toEqual([])
  })

  it("keeps the item's split method when claiming", () => {
    let r = ok(base(), { type: "split.set", targetId: "pizza", splitting: { method: "shares", portions: [] } })
    r = ok(r, { type: "item.claim", itemId: "pizza", personId: sam.id, portions: 1 }, guest)
    expect(r.lineItems[0].splitting).toEqual({ method: "shares", portions: [{ personId: sam.id, portions: 1 }] })
  })

  it("refuses quick claims on items split by exact amounts", () => {
    const r = ok(base(), { type: "split.set", targetId: "pizza", splitting: { method: "exact", amounts: [] } })
    expect(err(r, { type: "item.claim", itemId: "pizza", personId: alex.id, portions: 1 }).code).toBe("invalid")
  })

  it("reports items and people that have disappeared", () => {
    expect(err(base(), { type: "item.claim", itemId: "nope", personId: alex.id, portions: 1 }).code).toBe("not-found")
    expect(err(base(), { type: "item.claim", itemId: "pizza", personId: "ghost", portions: 1 }).code).toBe("not-found")
  })
})

describe("setting splits", () => {
  it("switches an item between methods", () => {
    const r = ok(base(), {
      type: "split.set",
      targetId: "beer",
      splitting: { method: "shares", portions: [{ personId: alex.id, portions: 1 }, { personId: sam.id, portions: 1 }] },
    })
    // Half the beer, plus the tip in proportion: 540 × 1500 / 5400 (the pizza is still unclaimed).
    expect(personTotal(computeSplit(r), alex.id)).toBe(1500 + 150)
  })

  it("accepts exact amounts that fit and rejects ones that exceed the price", () => {
    const fits = ok(base(), {
      type: "split.set",
      targetId: "pizza",
      splitting: { method: "exact", amounts: [{ personId: alex.id, amountInCents: 2000 }] },
    })
    expect(fits.lineItems[0].splitting?.amounts).toEqual([{ personId: alex.id, amountInCents: 2000 }])
    expect(
      err(base(), {
        type: "split.set",
        targetId: "pizza",
        splitting: {
          method: "exact",
          amounts: [
            { personId: alex.id, amountInCents: 2000 },
            { personId: sam.id, amountInCents: 401 },
          ],
        },
      }).code
    ).toBe("exceeds-total")
  })

  it("sets adjustment methods and rejects 'units' for charges", () => {
    const r = ok(base(), { type: "split.set", targetId: "tip", splitting: { method: "equal" } })
    expect(r.adjustments[0].splitting).toEqual({ method: "equal" })
    expect(
      err(base(), { type: "split.set", targetId: "tip", splitting: { method: "units", portions: [] } }).code
    ).toBe("invalid")
  })

  it("rejects splits that mention people who are not on the bill", () => {
    expect(
      err(base(), {
        type: "split.set",
        targetId: "tip",
        splitting: { method: "shares", portions: [{ personId: "ghost", portions: 1 }] },
      }).code
    ).toBe("not-found")
  })
})

describe("editing items (owner)", () => {
  it("keeps existing splits by id, adds new lines with sensible defaults, drops removed ones", () => {
    const claimed = ok(base(), { type: "item.claim", itemId: "pizza", personId: alex.id, portions: 1 })
    const r = ok(claimed, {
      type: "items.replace",
      lineItems: [
        { id: "pizza", name: "Pizza (large)", quantity: 1, totalPriceInCents: 2600 },
        { id: "new", name: "Garlic bread", quantity: 1, totalPriceInCents: 800 },
      ],
      adjustments: [{ id: "svc", name: "Service", amountInCents: 300 }],
    })
    expect(r.lineItems.map((i) => [i.id, i.name, i.splitting?.portions.length])).toEqual([
      ["pizza", "Pizza (large)", 1],
      ["new", "Garlic bread", 0],
    ])
    expect(r.adjustments).toEqual([{ id: "svc", name: "Service", amountInCents: 300, splitting: { method: "proportional" } }])
  })

  it("rejects duplicate ids and guests", () => {
    const op: Op = {
      type: "items.replace",
      lineItems: [
        { id: "a", name: "A", quantity: 1, totalPriceInCents: 1 },
        { id: "a", name: "B", quantity: 1, totalPriceInCents: 1 },
      ],
      adjustments: [],
    }
    expect(err(base(), op).code).toBe("invalid")
    expect(err(base(), { ...op, lineItems: [] }, guest).code).toBe("forbidden")
  })

  it("updates bill details", () => {
    const r = ok(base(), { type: "bill.update", billName: " Birthday ", businessName: "Luigi's" })
    expect(r.billName).toBe("Birthday")
    expect(r.metadata.businessName).toBe("Luigi's")
  })
})

describe("settling up", () => {
  const claimedBill = () =>
    applyOps(
      base(),
      [
        { type: "item.claim", itemId: "pizza", personId: alex.id, portions: 1 },
        { type: "item.claim", itemId: "beer", personId: sam.id, portions: 3 },
        { type: "bill.setPayer", personId: alex.id },
      ],
      owner
    )

  it("records the share at the time of payment", () => {
    const start = claimedBill()
    if (!start.ok) throw start.error
    const r = ok(start.receipt, { type: "payment.mark", personId: sam.id, paid: true }, guest)
    const share = personTotal(computeSplit(r), sam.id)
    expect(r.people[1].payment).toEqual({ amountInCents: share, at: guest.now })
  })

  it("unmarks a payment", () => {
    const start = claimedBill()
    if (!start.ok) throw start.error
    const paid = ok(start.receipt, { type: "payment.mark", personId: sam.id, paid: true })
    expect(ok(paid, { type: "payment.mark", personId: sam.id, paid: false }).people[1].payment).toBeUndefined()
  })

  it("the payer can't be marked as paying themselves, and becoming payer clears a payment", () => {
    const start = claimedBill()
    if (!start.ok) throw start.error
    expect(err(start.receipt, { type: "payment.mark", personId: alex.id, paid: true }).code).toBe("invalid")
    const samPaid = ok(start.receipt, { type: "payment.mark", personId: sam.id, paid: true })
    expect(ok(samPaid, { type: "bill.setPayer", personId: sam.id }).people[1].payment).toBeUndefined()
  })

  it("only the owner chooses the payer", () => {
    expect(err(base(), { type: "bill.setPayer", personId: alex.id }, guest).code).toBe("forbidden")
    expect(ok(base(), { type: "bill.setPayer", personId: null }).metadata.paidBy).toBeUndefined()
  })
})

describe("finalising (locking)", () => {
  const locked = () => ok(base(), { type: "bill.lock", locked: true })

  it("blocks split and item changes once finalised", () => {
    for (const op of [
      { type: "item.claim", itemId: "pizza", personId: alex.id, portions: 1 },
      { type: "split.set", targetId: "tip", splitting: { method: "equal" } },
      { type: "person.add", person: jo },
    ] satisfies Op[]) {
      expect(err(locked(), op).code).toBe("locked")
    }
  })

  it("still allows recording payments, choosing the payer and reopening", () => {
    expect(ok(locked(), { type: "payment.mark", personId: sam.id, paid: true }, guest).people[1].payment).toBeDefined()
    expect(ok(locked(), { type: "bill.setPayer", personId: alex.id }).metadata.paidBy).toBe(alex.id)
    expect(ok(locked(), { type: "bill.lock", locked: false }).isSettled).toBe(false)
  })

  it("only the owner can finalise", () => {
    expect(err(base(), { type: "bill.lock", locked: true }, guest).code).toBe("forbidden")
  })
})

describe("applyOps", () => {
  it("is all or nothing", () => {
    const result = applyOps(
      base(),
      [
        { type: "person.add", person: jo },
        { type: "person.add", person: { id: "x", name: "jo" } },
      ],
      owner
    )
    expect(result.ok).toBe(false)
  })

  it("does not mutate its input", () => {
    const input = base()
    const snapshot = JSON.parse(JSON.stringify(input))
    applyOps(input, [{ type: "item.claim", itemId: "pizza", personId: alex.id, portions: 1 }], owner)
    expect(input).toEqual(snapshot)
  })
})

describe("OpSchema (server-side validation)", () => {
  it("accepts every op shape the client sends", () => {
    const ops: Op[] = [
      { type: "person.add", person: { id: "a", name: "A" } },
      { type: "item.claim", itemId: "i", personId: "a", portions: 0 },
      { type: "split.set", targetId: "i", splitting: { method: "exact", amounts: [{ personId: "a", amountInCents: 1 }] } },
      { type: "split.set", targetId: "t", splitting: { method: "proportional" } },
      { type: "payment.mark", personId: "a", paid: true },
      { type: "bill.setPayer", personId: null },
    ]
    for (const op of ops) expect(OpSchema.safeParse(op).success).toBe(true)
  })

  it("rejects fractional portions, unknown types and oversized names", () => {
    expect(OpSchema.safeParse({ type: "item.claim", itemId: "i", personId: "a", portions: 1.5 }).success).toBe(false)
    expect(OpSchema.safeParse({ type: "share.steal" }).success).toBe(false)
    expect(OpSchema.safeParse({ type: "person.add", person: { id: "a", name: "x".repeat(61) } }).success).toBe(false)
  })
})

describe("bill.currency", () => {
  it("sets the receipt currency and what it cost at home", () => {
    const r = ok(bill(), { type: "bill.currency", currency: "JPY", conversion: { currency: "AUD", totalInCents: 4321 } })
    expect(r.metadata.currency).toBe("JPY")
    expect(r.metadata.conversion).toEqual({ currency: "AUD", totalInCents: 4321 })
  })

  it("clears both", () => {
    const start = ok(bill(), { type: "bill.currency", currency: "JPY", conversion: { currency: "AUD", totalInCents: 4321 } })
    const r = ok(start, { type: "bill.currency", currency: null, conversion: null })
    expect(r.metadata.currency).toBeUndefined()
    expect(r.metadata.conversion).toBeUndefined()
  })

  it("needs a receipt currency that differs from home", () => {
    expect(err(bill(), { type: "bill.currency", currency: null, conversion: { currency: "AUD", totalInCents: 1 } }).code).toBe("invalid")
    expect(err(bill(), { type: "bill.currency", currency: "AUD", conversion: { currency: "AUD", totalInCents: 1 } }).code).toBe("invalid")
  })

  it("is the owner's call, and still works once finalised", () => {
    expect(err(bill(), { type: "bill.currency", currency: "JPY", conversion: null }, guest).code).toBe("forbidden")
    const r = ok(bill({ isSettled: true }), { type: "bill.currency", currency: "JPY", conversion: null })
    expect(r.metadata.currency).toBe("JPY")
  })
})
