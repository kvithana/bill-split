import { describe, expect, it } from "vitest"
import { computeSplit } from "@/lib/split/engine"
import { currencyFlag, formatMoney, isCurrencyCode, makeMoney } from "@/lib/currency"
import { alex, bill, item, jo, sam } from "@/test/fixtures"

const claimed = (personId: string) => ({ method: "units" as const, portions: [{ personId, portions: 1 }] })

describe("formatMoney", () => {
  it("keeps the plain $ format without a currency", () => {
    expect(formatMoney(1250)).toBe("$12.50")
  })
  it("shows yen as whole numbers and euros with a symbol", () => {
    expect(formatMoney(120000, "JPY")).toBe("¥1,200")
    expect(formatMoney(1250, "EUR")).toBe("€12.50")
  })
})

describe("currency helpers", () => {
  it("knows real codes", () => {
    expect(isCurrencyCode("JPY")).toBe(true)
    expect(isCurrencyCode("jpy")).toBe(false)
    expect(isCurrencyCode("ZZZ1")).toBe(false)
  })
  it("draws a flag from the code", () => {
    expect(currencyFlag("JPY")).toBe("🇯🇵")
  })
})

describe("makeMoney", () => {
  const trip = (conversion?: { currency: string; totalInCents: number }) =>
    bill({
      people: [alex, sam, jo],
      metadata: { totalInCents: 0, currency: "JPY", ...(conversion ? { conversion } : {}) },
      lineItems: [item("a", 100000, { splitting: claimed(alex.id) }), item("b", 100000, { splitting: claimed(sam.id) }), item("c", 100000, { splitting: claimed(jo.id) })],
    })

  it("shows everything in the receipt's currency without a conversion", () => {
    const r = trip()
    const money = makeMoney(r, computeSplit(r))
    expect(money.home).toBeUndefined()
    expect(money.share(alex.id, 100000)).toBe("¥1,000")
    expect(money.original(100000)).toBeNull()
  })

  it("converts shares so they add up to exactly what the payer was charged", () => {
    const r = trip({ currency: "AUD", totalInCents: 1000 })
    const split = computeSplit(r)
    const money = makeMoney(r, split)
    const shares = [alex, sam, jo].map((p) => money.share(p.id, split.people.find((s) => s.personId === p.id)!.totalInCents))
    // $10.00 three ways: 3.34 + 3.33 + 3.33, never 3.33 × 3
    expect(shares.sort()).toEqual(["A$3.33", "A$3.33", "A$3.34"])
    expect(money.owed(300000)).toBe("A$10.00")
    expect(money.bill(300000)).toBe("¥3,000")
  })

  it("ignores a conversion without a receipt currency", () => {
    const r = bill({ metadata: { totalInCents: 0, conversion: { currency: "AUD", totalInCents: 1000 } }, lineItems: [item("a", 500)] })
    expect(makeMoney(r, computeSplit(r)).home).toBeUndefined()
  })
})
