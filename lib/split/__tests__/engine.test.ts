import { describe, expect, it } from "vitest"
import { computeSplit, personTotal } from "../engine"
import { normalizeReceipt } from "../normalize"
import type { Receipt } from "@/lib/types"
import { adjustment, alex, bill, item, jo, rng, sam } from "@/test/fixtures"

function expectBalanced(receipt: Receipt) {
  const split = computeSplit(receipt)
  const people = split.people.reduce((s, p) => s + p.totalInCents, 0)
  expect(people + split.unallocated.totalInCents).toBe(split.totalInCents)
  for (const a of split.allocations) {
    const parts = Object.values(a.byPerson).reduce((s, v) => s + v, 0)
    expect(parts + a.unallocatedInCents).toBe(a.totalInCents)
  }
  return split
}

describe("computeSplit — line items", () => {
  it("leaves everything unallocated when nobody has claimed anything", () => {
    const split = expectBalanced(bill({ people: [alex], lineItems: [item("pizza", 2400)] }))
    expect(split.unallocated.totalInCents).toBe(2400)
    expect(split.allocations[0].status).toBe("unclaimed")
    expect(split.isFullyAllocated).toBe(false)
  })

  it("units: claiming 1 of 3 beers charges a third and leaves two unclaimed", () => {
    const split = expectBalanced(
      bill({
        people: [alex],
        lineItems: [item("beer", 3000, { quantity: 3, splitting: { method: "units", portions: [{ personId: alex.id, portions: 1 }] } })],
      })
    )
    expect(personTotal(split, alex.id)).toBe(1000)
    expect(split.unallocated.totalInCents).toBe(2000)
    expect(split.allocations[0]).toMatchObject({ status: "partial", units: { claimed: 1, quantity: 3 } })
    expect(split.unallocated.lines[0].detail).toBe("2 of 3 unclaimed")
  })

  it("units: three people each claiming a single shared dish split it three ways (no overcharge)", () => {
    const split = expectBalanced(
      bill({
        people: [alex, sam, jo],
        lineItems: [
          item("platter", 1000, {
            splitting: {
              method: "units",
              portions: [alex, sam, jo].map((p) => ({ personId: p.id, portions: 1 })),
            },
          }),
        ],
      })
    )
    expect(split.people.map((p) => p.totalInCents)).toEqual([334, 333, 333])
    expect(split.isFullyAllocated).toBe(true)
    expect(split.people[0].lines[0].detail).toBe("shared 3 ways")
  })

  it("shares: splits the whole price by weight, regardless of quantity", () => {
    const split = expectBalanced(
      bill({
        people: [alex, sam],
        lineItems: [
          item("wine", 6000, {
            quantity: 1,
            splitting: {
              method: "shares",
              portions: [
                { personId: alex.id, portions: 2 },
                { personId: sam.id, portions: 1 },
              ],
            },
          }),
        ],
      })
    )
    expect(personTotal(split, alex.id)).toBe(4000)
    expect(personTotal(split, sam.id)).toBe(2000)
    expect(split.people[0].lines[0].detail).toBe("2/3 share")
  })

  it("shares: a single claimant takes the whole item even when quantity > 1", () => {
    const split = expectBalanced(
      bill({
        people: [alex],
        lineItems: [item("chips", 900, { quantity: 3, splitting: { method: "shares", portions: [{ personId: alex.id, portions: 1 }] } })],
      })
    )
    expect(personTotal(split, alex.id)).toBe(900)
    expect(split.isFullyAllocated).toBe(true)
  })

  it("exact: charges typed amounts and leaves the rest unallocated", () => {
    const split = expectBalanced(
      bill({
        people: [alex, sam],
        lineItems: [
          item("cake", 2000, {
            splitting: {
              method: "exact",
              portions: [],
              amounts: [
                { personId: alex.id, amountInCents: 500 },
                { personId: sam.id, amountInCents: 1200 },
              ],
            },
          }),
        ],
      })
    )
    expect(personTotal(split, alex.id)).toBe(500)
    expect(personTotal(split, sam.id)).toBe(1200)
    expect(split.unallocated.totalInCents).toBe(300)
  })

  it("exact: amounts that outgrow a price edited down are scaled and flagged, never overcharged", () => {
    const split = expectBalanced(
      bill({
        people: [alex, sam],
        lineItems: [
          item("cake", 1000, {
            splitting: {
              method: "exact",
              portions: [],
              amounts: [
                { personId: alex.id, amountInCents: 1000 },
                { personId: sam.id, amountInCents: 1000 },
              ],
            },
          }),
        ],
      })
    )
    expect(split.allocations[0].overAllocated).toBe(true)
    expect(personTotal(split, alex.id) + personTotal(split, sam.id)).toBe(1000)
  })

  it("handles negative line items (a discount line) without breaking the total", () => {
    const split = expectBalanced(
      bill({
        people: [alex, sam],
        lineItems: [
          item("voucher", -1001, {
            splitting: { method: "shares", portions: [{ personId: alex.id, portions: 1 }, { personId: sam.id, portions: 1 }] },
          }),
        ],
      })
    )
    expect(split.people.map((p) => p.totalInCents)).toEqual([-501, -500])
  })

  it("marks zero-priced items as empty, not unclaimed", () => {
    const split = expectBalanced(bill({ people: [alex], lineItems: [item("water", 0)] }))
    expect(split.allocations[0].status).toBe("empty")
    expect(split.isFullyAllocated).toBe(true)
  })
})

describe("computeSplit — adjustments", () => {
  const claimed = (personId: string, id: string, cents: number) =>
    item(id, cents, { splitting: { method: "units", portions: [{ personId, portions: 1 }] } })

  it("proportional: follows each person's item subtotal", () => {
    const split = expectBalanced(
      bill({
        people: [alex, sam],
        lineItems: [claimed(alex.id, "steak", 3000), claimed(sam.id, "salad", 1000)],
        adjustments: [adjustment("tip", 400)],
      })
    )
    expect(personTotal(split, alex.id)).toBe(3300)
    expect(personTotal(split, sam.id)).toBe(1100)
  })

  it("proportional: the share of unclaimed food stays visibly unallocated instead of vanishing", () => {
    const split = expectBalanced(
      bill({
        people: [alex],
        lineItems: [claimed(alex.id, "steak", 3000), item("dessert", 1000)],
        adjustments: [adjustment("surcharge", 400)],
      })
    )
    expect(personTotal(split, alex.id)).toBe(3300)
    // $10 of dessert + its $1 of surcharge
    expect(split.unallocated.totalInCents).toBe(1100)
    expect(split.unallocated.lines.map((l) => l.id)).toEqual(["dessert", "surcharge"])
  })

  it("proportional: with no priced items falls back to an even split", () => {
    const split = expectBalanced(
      bill({ people: [alex, sam], adjustments: [adjustment("booking fee", 1001)] })
    )
    expect(split.people.map((p) => p.totalInCents)).toEqual([501, 500])
  })

  it("equal: divides evenly between everyone on the bill", () => {
    const split = expectBalanced(
      bill({
        people: [alex, sam, jo],
        lineItems: [claimed(alex.id, "steak", 9000)],
        adjustments: [adjustment("cover", 1000, { method: "equal" })],
      })
    )
    expect(split.people.map((p) => p.totalInCents)).toEqual([9334, 333, 333])
  })

  it("equal/proportional: with nobody on the bill the charge is unallocated", () => {
    const split = expectBalanced(bill({ adjustments: [adjustment("tip", 500, { method: "equal" })] }))
    expect(split.unallocated.totalInCents).toBe(500)
  })

  it("shares: only the chosen people pay, by weight", () => {
    const split = expectBalanced(
      bill({
        people: [alex, sam, jo],
        adjustments: [
          adjustment("corkage", 900, {
            method: "shares",
            portions: [
              { personId: alex.id, portions: 2 },
              { personId: jo.id, portions: 1 },
            ],
          }),
        ],
      })
    )
    expect(split.people.map((p) => p.totalInCents)).toEqual([600, 0, 300])
  })

  it("shares with nobody chosen leaves the charge unallocated", () => {
    const split = expectBalanced(
      bill({ people: [alex], adjustments: [adjustment("corkage", 900, { method: "shares", portions: [] })] })
    )
    expect(split.unallocated.totalInCents).toBe(900)
  })

  it("discounts reduce what people owe, proportionally", () => {
    const split = expectBalanced(
      bill({
        people: [alex, sam],
        lineItems: [claimed(alex.id, "a", 3000), claimed(sam.id, "b", 1000)],
        adjustments: [adjustment("10% off", -400)],
      })
    )
    expect(personTotal(split, alex.id)).toBe(2700)
    expect(personTotal(split, sam.id)).toBe(900)
  })

  it("builds a readable per-person breakdown", () => {
    const split = computeSplit(
      bill({
        people: [alex, sam],
        lineItems: [claimed(alex.id, "steak", 3000)],
        adjustments: [adjustment("tip", 300), adjustment("cover", 200, { method: "equal" })],
      })
    )
    const alexSplit = split.people[0]
    expect(alexSplit.lines).toEqual([
      { id: "steak", kind: "item", name: "steak", amountInCents: 3000, detail: undefined },
      { id: "tip", kind: "adjustment", name: "tip", amountInCents: 300, detail: "proportional" },
      { id: "cover", kind: "adjustment", name: "cover", amountInCents: 100, detail: "split evenly" },
    ])
    expect(alexSplit).toMatchObject({ itemsInCents: 3000, adjustmentsInCents: 400, totalInCents: 3400 })
  })
})

describe("computeSplit — invariant over random bills", () => {
  it("person totals + unallocated always equal the bill total, to the cent (500 bills)", () => {
    const r = rng(2026)
    const people = [alex, sam, jo, { id: "p-4", name: "Kim" }, { id: "p-5", name: "Lee" }]
    for (let n = 0; n < 500; n++) {
      const onBill = people.slice(0, r.int(0, people.length))
      const pickPortions = () =>
        onBill.filter(() => r.chance(0.5)).map((p) => ({ personId: p.id, portions: r.int(1, 4) }))
      const pickAmounts = () =>
        onBill.filter(() => r.chance(0.5)).map((p) => ({ personId: p.id, amountInCents: r.int(1, 3000) }))

      const lineItems = Array.from({ length: r.int(0, 8) }, (_, i) => {
        const method = r.pick(["units", "shares", "exact"] as const)
        return item(`i${i}`, r.int(-500, 9000), {
          quantity: r.int(1, 5),
          splitting:
            method === "exact"
              ? { method, portions: [], amounts: pickAmounts() }
              : { method, portions: pickPortions() },
        })
      })
      const adjustments = Array.from({ length: r.int(0, 4) }, (_, i) => {
        const method = r.pick(["proportional", "equal", "shares", "exact"] as const)
        return adjustment(
          `a${i}`,
          r.int(-2000, 2000),
          method === "shares"
            ? { method, portions: pickPortions() }
            : method === "exact"
              ? { method, amounts: pickAmounts() }
              : { method }
        )
      })
      expectBalanced(normalizeReceipt(bill({ people: onBill, lineItems, adjustments })))
    }
  })
})
