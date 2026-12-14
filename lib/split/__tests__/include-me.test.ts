import { describe, expect, it } from "vitest"
import type { Receipt } from "@/lib/types"
import { includeMe } from "../include-me"

const bill = (overrides: Partial<Receipt> = {}): Receipt =>
  ({
    id: "r1",
    createdAt: new Date(0).toISOString(),
    billName: "Dinner",
    metadata: { businessName: "Cafe" },
    lineItems: [],
    adjustments: [],
    people: [],
    ...overrides,
  }) as unknown as Receipt

describe("includeMe", () => {
  it("adds you first and makes you the payer", () => {
    const { receipt, me } = includeMe(bill({ people: [{ id: "a", name: "Sam" }] }), "  Kalana ", () => "me")
    expect(me).toEqual({ id: "me", name: "Kalana" })
    expect(receipt.people.map((p) => p.name)).toEqual(["Kalana", "Sam"])
    expect(receipt.metadata.paidBy).toBe("me")
  })

  it("matches an existing person with your name instead of adding a duplicate", () => {
    const { receipt, me } = includeMe(bill({ people: [{ id: "k", name: "kalana" }] }), "Kalana", () => "new")
    expect(me?.id).toBe("k")
    expect(receipt.people).toHaveLength(1)
    expect(receipt.metadata.paidBy).toBe("k")
  })

  it("keeps a payer that's already set", () => {
    const start = bill({ people: [{ id: "s", name: "Sam" }], metadata: { businessName: "Cafe", paidBy: "s" } as Receipt["metadata"] })
    const { receipt } = includeMe(start, "Kalana", () => "me")
    expect(receipt.metadata.paidBy).toBe("s")
  })

  it("does nothing without a name", () => {
    const start = bill()
    const { receipt, me } = includeMe(start, "   ", () => "me")
    expect(me).toBeNull()
    expect(receipt).toBe(start)
  })
})
