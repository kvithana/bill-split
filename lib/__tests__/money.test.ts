import { describe, expect, it } from "vitest"
import { centsToInput, formatCurrency, parseMoney } from "../money"

describe("formatCurrency", () => {
  it.each([
    [0, "$0.00"],
    [5, "$0.05"],
    [1250, "$12.50"],
    [123456, "$1,234.56"],
    [-300, "-$3.00"],
    [Number.NaN, "$0.00"],
  ])("%s → %s", (cents, text) => expect(formatCurrency(cents)).toBe(text))
})

describe("centsToInput", () => {
  it.each([
    [1250, "12.50"],
    [5, "0.05"],
    [-300, "-3.00"],
  ])("%s → %s", (cents, text) => expect(centsToInput(cents)).toBe(text))
})

describe("parseMoney", () => {
  it.each([
    ["12.50", 1250],
    ["$12.50", 1250],
    ["12", 1200],
    ["12.5", 1250],
    [".5", 50],
    ["0.1", 10],
    ["12,50", 1250],
    ["1,234.56", 123456],
    ["-3", -300],
    ["$-3", -300],
    ["-$3.00", -300],
    ["(4.00)", -400],
    ["0.005", 1],
    ["0.004", 0],
    [" 7 . 25 ", 725],
    ["-0", 0],
  ])("%j → %s", (text, cents) => expect(parseMoney(text)).toBe(cents))

  it.each(["", "   ", "abc", "1.2.3", "12a", "$", ".", "1,23,4"])("%j → null", (text) => {
    expect(parseMoney(text)).toBeNull()
  })

  it("round-trips with centsToInput", () => {
    for (const cents of [0, 1, 99, 100, 1999, -2550, 1_000_001]) {
      expect(parseMoney(centsToInput(cents))).toBe(cents)
    }
  })
})
