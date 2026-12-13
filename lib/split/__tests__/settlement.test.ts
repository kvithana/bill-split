import { describe, expect, it } from "vitest"
import { computeSplit } from "../engine"
import { computeSettlement } from "../settlement"
import type { Receipt } from "@/lib/types"
import { alex, bill, item, jo, sam } from "@/test/fixtures"

const claim = (id: string, cents: number, personId: string) =>
  item(id, cents, { splitting: { method: "units", portions: [{ personId, portions: 1 }] } })

function settle(receipt: Receipt) {
  return computeSettlement(receipt, computeSplit(receipt))
}

const dinner = (overrides: Partial<Receipt> = {}) =>
  bill({
    people: [alex, sam, jo],
    lineItems: [claim("a", 3000, alex.id), claim("s", 2000, sam.id), claim("j", 1000, jo.id)],
    metadata: { totalInCents: 6000, paidBy: alex.id },
    ...overrides,
  })

describe("computeSettlement", () => {
  it("everyone but the payer owes their share", () => {
    const s = settle(dinner())
    expect(s.payerId).toBe(alex.id)
    expect(s.entries.map((e) => [e.name, e.status, e.outstandingInCents])).toEqual([
      ["Alex", "payer", 0],
      ["Sam", "owes", 2000],
      ["Jo", "owes", 1000],
    ])
    expect(s.outstandingInCents).toBe(3000)
    expect(s.isSettled).toBe(false)
  })

  it("is settled once everyone has paid", () => {
    const r = dinner({
      people: [
        alex,
        { ...sam, payment: { amountInCents: 2000, at: "t" } },
        { ...jo, payment: { amountInCents: 1000, at: "t" } },
      ],
    })
    const s = settle(r)
    expect(s.entries.map((e) => e.status)).toEqual(["payer", "paid", "paid"])
    expect(s.collectedInCents).toBe(3000)
    expect(s.isSettled).toBe(true)
  })

  it("shows the difference when a share changes after paying", () => {
    const r = dinner({
      people: [
        alex,
        { ...sam, payment: { amountInCents: 1500, at: "t" } },
        { ...jo, payment: { amountInCents: 1200, at: "t" } },
      ],
    })
    const [, s, j] = settle(r).entries
    expect(s).toMatchObject({ status: "partly-paid", outstandingInCents: 500 })
    expect(j).toMatchObject({ status: "overpaid", outstandingInCents: -200 })
  })

  it("isn't settled while money is unclaimed, even if everyone has paid", () => {
    const r = dinner({
      lineItems: [claim("a", 3000, alex.id), item("mystery", 500)],
      people: [alex, { ...sam, payment: { amountInCents: 0, at: "t" } }, { ...jo, payment: { amountInCents: 0, at: "t" } }],
    })
    expect(settle(r).isSettled).toBe(false)
  })

  it("people with nothing to pay are 'nothing-owed', not debtors", () => {
    const r = dinner({ lineItems: [claim("a", 3000, alex.id)] })
    expect(settle(r).entries.slice(1).map((e) => e.status)).toEqual(["nothing-owed", "nothing-owed"])
    expect(settle(r).isSettled).toBe(true)
  })

  it("without a payer, still tracks who has paid", () => {
    const r = dinner({ metadata: { totalInCents: 0 }, people: [alex, { ...sam, payment: { amountInCents: 2000, at: "t" } }, jo] })
    const s = settle(r)
    expect(s.payerId).toBeUndefined()
    expect(s.entries.map((e) => e.status)).toEqual(["owes", "paid", "owes"])
    expect(s.outstandingInCents).toBe(4000)
  })
})
