import { describe, expect, it } from "vitest"
import { allocate } from "../allocate"
import { rng } from "@/test/fixtures"

const sum = (m: Map<string, number>) => [...m.values()].reduce((s, v) => s + v, 0)

describe("allocate", () => {
  it("splits $10 three ways into 334 / 333 / 333, first party gets the spare cent", () => {
    const result = allocate(1000, [
      { key: "a", weight: 1 },
      { key: "b", weight: 1 },
      { key: "c", weight: 1 },
    ])
    expect([...result.values()]).toEqual([334, 333, 333])
  })

  it("gives spare cents to the largest remainders, not just the first party", () => {
    // 100 * 1/6 = 16.67, 100 * 5/6 = 83.33 → 17 / 83
    const result = allocate(100, [
      { key: "a", weight: 1 },
      { key: "b", weight: 5 },
    ])
    expect(result.get("a")).toBe(17)
    expect(result.get("b")).toBe(83)
  })

  it("splits negative totals (discounts) symmetrically", () => {
    const result = allocate(-1000, [
      { key: "a", weight: 1 },
      { key: "b", weight: 1 },
      { key: "c", weight: 1 },
    ])
    expect([...result.values()]).toEqual([-334, -333, -333])
  })

  it("gives zero-weight parties nothing but still lists them", () => {
    const result = allocate(500, [
      { key: "a", weight: 0 },
      { key: "b", weight: 2 },
    ])
    expect(result.get("a")).toBe(0)
    expect(result.get("b")).toBe(500)
  })

  it("allocates nothing when no party has weight", () => {
    const result = allocate(500, [{ key: "a", weight: 0 }])
    expect(sum(result)).toBe(0)
  })

  it("supports fractional weights", () => {
    const result = allocate(1000, [
      { key: "a", weight: 0.5 },
      { key: "b", weight: 1.5 },
    ])
    expect(result.get("a")).toBe(250)
    expect(result.get("b")).toBe(750)
  })

  it("always sums to the total exactly (1,000 random cases)", () => {
    const r = rng(42)
    for (let i = 0; i < 1000; i++) {
      const total = r.int(-50_000, 50_000)
      const parties = Array.from({ length: r.int(1, 9) }, (_, j) => ({
        key: `p${j}`,
        weight: r.chance(0.1) ? 0 : r.int(1, 7),
      }))
      const result = allocate(total, parties)
      const hasWeight = parties.some((p) => p.weight > 0)
      expect(sum(result)).toBe(hasWeight ? total : 0)
      for (const v of result.values()) expect(Number.isInteger(v)).toBe(true)
    }
  })

  it("never differs from the exact share by a cent or more", () => {
    const r = rng(7)
    for (let i = 0; i < 300; i++) {
      const total = r.int(0, 100_000)
      const parties = Array.from({ length: r.int(1, 6) }, (_, j) => ({ key: `p${j}`, weight: r.int(1, 5) }))
      const weightSum = parties.reduce((s, p) => s + p.weight, 0)
      const result = allocate(total, parties)
      for (const p of parties) {
        expect(Math.abs(result.get(p.key)! - (total * p.weight) / weightSum)).toBeLessThan(1)
      }
    }
  })
})
