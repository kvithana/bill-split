/**
 * Divide `totalInCents` between parties in proportion to their weights, in whole cents,
 * so the parts always add back up to the total exactly (largest remainder method).
 *
 * - Leftover cents go to the parties with the largest fractional remainder; ties go to
 *   the party listed first, so the result is deterministic.
 * - Negative totals (discounts) are divided the same way and negated.
 * - Parties with a weight of zero or less get nothing. If no party has weight, nothing is
 *   allocated and every party gets 0 (the caller decides where that money goes).
 */
export function allocate<K extends string>(
  totalInCents: number,
  parties: ReadonlyArray<{ key: K; weight: number }>
): Map<K, number> {
  const result = new Map<K, number>()
  for (const p of parties) result.set(p.key, (result.get(p.key) ?? 0) + 0)

  const weighted = parties.filter((p) => Number.isFinite(p.weight) && p.weight > 0)
  const weightSum = weighted.reduce((sum, p) => sum + p.weight, 0)
  const total = Math.round(totalInCents)
  if (weightSum <= 0 || total === 0) return result

  const sign = total < 0 ? -1 : 1
  const abs = Math.abs(total)

  const shares = weighted.map((p, index) => {
    const exact = (abs * p.weight) / weightSum
    const floor = Math.floor(exact + 1e-9)
    return { key: p.key, floor, remainder: exact - floor, index }
  })

  let leftover = abs - shares.reduce((sum, s) => sum + s.floor, 0)
  const byRemainder = [...shares].sort((a, b) => b.remainder - a.remainder || a.index - b.index)
  for (let i = 0; leftover > 0; i = (i + 1) % byRemainder.length, leftover--) {
    byRemainder[i].floor += 1
  }

  for (const s of shares) {
    result.set(s.key, (result.get(s.key) ?? 0) + sign * s.floor)
  }
  return result
}
