import { describe, expect, it } from "vitest"
import { findPersonByName, LEGACY_UNALLOCATED_ID, normalizeReceipt } from "../normalize"
import type { Receipt } from "@/lib/types"
import { alex, bill, sam } from "@/test/fixtures"

describe("normalizeReceipt — upgrading legacy bills", () => {
  it("strips the stored 'unallocated' pseudo-person and defaults items to units", () => {
    const legacy = bill({
      people: [alex],
      lineItems: [
        {
          id: "beer",
          name: "Beer",
          quantity: 3,
          totalPriceInCents: 3000,
          splitting: {
            portions: [
              { personId: alex.id, portions: 1 },
              { personId: LEGACY_UNALLOCATED_ID, portions: 2 },
            ],
          },
        },
      ],
    })
    expect(normalizeReceipt(legacy).lineItems[0].splitting).toEqual({
      method: "units",
      portions: [{ personId: alex.id, portions: 1 }],
    })
  })

  it("renames the legacy 'manual' adjustment method to shares", () => {
    const legacy = bill({
      people: [alex],
      adjustments: [
        {
          id: "tip",
          name: "Tip",
          amountInCents: 100,
          splitting: { method: "manual" as never, portions: [{ personId: alex.id, portions: 1 }] },
        },
      ],
    })
    expect(normalizeReceipt(legacy).adjustments[0].splitting).toEqual({
      method: "shares",
      portions: [{ personId: alex.id, portions: 1 }],
    })
  })

  it("defaults adjustments with no splitting to proportional and drops stray portions", () => {
    const raw = bill({
      adjustments: [{ id: "a", name: "Tip", amountInCents: 100, splitting: undefined as never }],
    })
    expect(normalizeReceipt(raw).adjustments[0].splitting).toEqual({ method: "proportional" })
  })
})

describe("normalizeReceipt — rejecting bad data", () => {
  it("drops claims by people who are not on the bill, fractional and negative portions", () => {
    const raw = bill({
      people: [alex],
      lineItems: [
        {
          id: "x",
          name: "X",
          quantity: 2,
          totalPriceInCents: 100,
          splitting: {
            method: "units",
            portions: [
              { personId: "ghost", portions: 1 },
              { personId: alex.id, portions: 0.5 },
              { personId: alex.id, portions: -1 },
              { personId: "undefined", portions: 1 },
            ],
          },
        },
      ],
    })
    expect(normalizeReceipt(raw).lineItems[0].splitting?.portions).toEqual([])
  })

  it("merges duplicate claims by the same person", () => {
    const raw = bill({
      people: [alex],
      lineItems: [
        {
          id: "x",
          name: "X",
          quantity: 3,
          totalPriceInCents: 300,
          splitting: {
            method: "units",
            portions: [
              { personId: alex.id, portions: 1 },
              { personId: alex.id, portions: 1 },
            ],
          },
        },
      ],
    })
    expect(normalizeReceipt(raw).lineItems[0].splitting?.portions).toEqual([{ personId: alex.id, portions: 2 }])
  })

  it("dedupes people and items by id and trims names", () => {
    const raw = bill({
      people: [alex, { ...alex, name: "Alex 2" }, { id: "p2", name: "  Sam  " }],
      lineItems: [
        { id: "x", name: "X", quantity: 1, totalPriceInCents: 1 },
        { id: "x", name: "dup", quantity: 1, totalPriceInCents: 1 },
      ],
    })
    const normalized = normalizeReceipt(raw)
    expect(normalized.people.map((p) => p.name)).toEqual(["Alex", "Sam"])
    expect(normalized.lineItems).toHaveLength(1)
  })

  it("repairs nonsense quantities and prices", () => {
    const raw = bill({
      lineItems: [{ id: "x", name: "X", quantity: 0, totalPriceInCents: 12.4 as number }],
    })
    expect(normalizeReceipt(raw).lineItems[0]).toMatchObject({ quantity: 1, totalPriceInCents: 12 })
  })

  it("unsets a payer who has left the bill", () => {
    const raw = bill({ people: [alex], metadata: { totalInCents: 0, paidBy: sam.id } })
    expect(normalizeReceipt(raw).metadata.paidBy).toBeUndefined()
  })

  it("keeps valid payments and drops malformed ones", () => {
    const raw = bill({
      people: [
        { ...alex, payment: { amountInCents: 500, at: "2026-12-01" } },
        { ...sam, payment: { amountInCents: "lots", at: 1 } as never },
      ],
    })
    const [a, s] = normalizeReceipt(raw).people
    expect(a.payment).toEqual({ amountInCents: 500, at: "2026-12-01" })
    expect(s.payment).toBeUndefined()
  })

  it("survives garbage shapes without throwing", () => {
    const garbage = {
      ...bill(),
      people: "nope",
      lineItems: [null, 3, { name: "no id" }],
      adjustments: undefined,
      metadata: null,
    } as unknown as Receipt
    const normalized = normalizeReceipt(garbage)
    expect(normalized.people).toEqual([])
    expect(normalized.lineItems).toEqual([])
    expect(normalized.adjustments).toEqual([])
    expect(normalized.metadata).toEqual({ totalInCents: 0 })
  })

  it("is idempotent", () => {
    const raw = bill({
      people: [alex, sam],
      lineItems: [
        { id: "x", name: "X", quantity: 2, totalPriceInCents: 100, splitting: { method: "shares", portions: [{ personId: alex.id, portions: 2 }] } },
      ],
      adjustments: [{ id: "t", name: "T", amountInCents: 10, splitting: { method: "exact", amounts: [{ personId: sam.id, amountInCents: 5 }] } }],
    })
    const once = normalizeReceipt(raw)
    expect(normalizeReceipt(once)).toEqual(once)
  })
})

describe("findPersonByName", () => {
  it("matches case- and whitespace-insensitively", () => {
    expect(findPersonByName([alex], "  aLeX ")).toBe(alex)
    expect(findPersonByName([alex], "Alexa")).toBeUndefined()
    expect(findPersonByName([alex], "   ")).toBeUndefined()
  })
})
