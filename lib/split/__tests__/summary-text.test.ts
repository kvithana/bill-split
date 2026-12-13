import { describe, expect, it } from "vitest"
import { applyOps } from "../ops"
import { computeSplit } from "../engine"
import { computeSettlement } from "../settlement"
import { summaryText } from "../summary-text"
import { adjustment, alex, bill, item, jo, sam } from "@/test/fixtures"

function text(ops: Parameters<typeof applyOps>[1], link?: string) {
  const start = bill({
    people: [alex, sam, jo],
    lineItems: [item("pizza", 3000, { name: "Pizza" }), item("wine", 2000, { name: "Wine" })],
    adjustments: [adjustment("tip", 500)],
  })
  const result = applyOps(start, ops, { role: "owner", now: "2026-12-13T00:00:00.000Z" })
  if (!result.ok) throw new Error(result.error.message)
  const split = computeSplit(result.receipt)
  return summaryText(result.receipt, split, computeSettlement(result.receipt, split), link)
}

describe("summaryText", () => {
  it("lists what everyone owes the payer, and their own share separately", () => {
    const out = text([
      { type: "item.claim", itemId: "pizza", personId: alex.id, portions: 1 },
      { type: "item.claim", itemId: "wine", personId: sam.id, portions: 1 },
      { type: "bill.setPayer", personId: alex.id },
      { type: "payment.mark", personId: sam.id, paid: true },
    ])
    expect(out).toContain("Trattoria — Friday dinner")
    expect(out).toContain("Total $55.00")
    expect(out).toContain("Alex paid. What everyone owes them:")
    expect(out).toContain("• Sam: $22.00 (paid ✓)")
    expect(out).toContain("• Jo: $0.00")
    expect(out).toContain("(Alex's own share: $33.00)")
    expect(out).not.toContain("Still unclaimed")
  })

  it("calls out unclaimed money and appends the link", () => {
    const out = text([{ type: "item.claim", itemId: "pizza", personId: alex.id, portions: 1 }], "https://split.example/s/key")
    expect(out).toContain("What everyone owes:")
    expect(out).toContain("Still unclaimed: $22.00")
    expect(out.trim().endsWith("Claim your items: https://split.example/s/key")).toBe(true)
  })
})
