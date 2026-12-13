import { describe, expect, it } from "vitest"
import { computeReceiptHash, type HashedFields } from "./hash"

const base: HashedFields = {
  lineItems: [{ id: "li1", name: "Burger", quantity: 1, totalPriceInCents: 1200 }],
  people: [{ id: "p1", name: "Alice" }],
  adjustments: [{ id: "a1", name: "Tip", amountInCents: 200, splitting: { method: "proportional" } }],
  billName: "Dinner",
  metadata: { totalInCents: 1400 },
}

describe("computeReceiptHash", () => {
  it("is a stable 64-char hex digest", async () => {
    const hash = await computeReceiptHash(base)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(await computeReceiptHash({ ...base })).toBe(hash)
  })

  it.each<[string, Partial<HashedFields>]>([
    ["line items", { lineItems: [] }],
    ["people", { people: [] }],
    ["adjustments", { adjustments: [] }],
    ["bill name", { billName: "Lunch" }],
    ["metadata (payer)", { metadata: { totalInCents: 1400, paidBy: "p1" } }],
    ["a payment", { people: [{ id: "p1", name: "Alice", payment: { amountInCents: 1, at: "t" } }] }],
    ["the finalised flag", { isSettled: true }],
    ["the share key", { shareKey: "abc" }],
  ])("changes when %s change", async (_label, change) => {
    expect(await computeReceiptHash({ ...base, ...change })).not.toBe(await computeReceiptHash(base))
  })
})
