/** Money is always an integer number of cents. These helpers are the only place we convert. */

export function formatCurrency(cents: number): string {
  if (!Number.isFinite(cents)) return "$0.00"
  const sign = cents < 0 ? "-" : ""
  const abs = Math.abs(Math.round(cents))
  const dollars = Math.floor(abs / 100)
  const rest = String(abs % 100).padStart(2, "0")
  return `${sign}$${dollars.toLocaleString("en-US")}.${rest}`
}

/** Dollars-and-cents text for an input field: 1250 → "12.50", -300 → "-3.00". */
export function centsToInput(cents: number): string {
  if (!Number.isFinite(cents)) return ""
  const sign = cents < 0 ? "-" : ""
  const abs = Math.abs(Math.round(cents))
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`
}

/**
 * Parse what someone typed into a money field. Accepts "$12.50", "12,50" (comma decimal),
 * "1,234.5", "-3", "(4.00)" and returns cents, or null when it is not a number.
 * Works on the digits as text so 0.1 + 0.2 style float error can never creep in.
 */
export function parseMoney(input: string): number | null {
  let text = input.trim().replace(/\s/g, "")
  if (!text) return null

  let negative = false
  if (/^\(.*\)$/.test(text)) {
    negative = true
    text = text.slice(1, -1)
  }
  if (text.startsWith("-")) {
    negative = !negative
    text = text.slice(1)
  }
  text = text.replace(/^\$/, "")
  if (text.startsWith("-")) {
    negative = !negative
    text = text.slice(1)
  }

  // A lone comma followed by 1–2 digits at the end is a decimal comma ("12,5").
  if (/^\d+,\d{1,2}$/.test(text)) text = text.replace(",", ".")
  // Otherwise commas are thousands separators.
  if (!/^(\d{1,3}(,\d{3})+|\d+)?(\.\d*)?$/.test(text)) return null
  text = text.replace(/,/g, "")
  if (text === "" || text === ".") return null

  const [whole = "0", fraction = ""] = text.split(".")
  const fractionDigits = (fraction + "000").slice(0, 3)
  // Round half up on the third decimal place.
  let cents = Number(whole || "0") * 100 + Number(fractionDigits.slice(0, 2))
  if (Number(fractionDigits[2]) >= 5) cents += 1
  if (!Number.isSafeInteger(cents)) return null
  return negative && cents !== 0 ? -cents : cents
}
