import type { Receipt } from "@/lib/types"
import { makeMoney } from "@/lib/currency"
import type { SplitResult } from "./engine"
import type { Settlement } from "./settlement"

/** Plain-text summary for pasting into a group chat. */
export function summaryText(receipt: Receipt, split: SplitResult, settlement: Settlement, link?: string): string {
  const money = makeMoney(receipt, split)
  const title = [receipt.metadata.businessName, receipt.billName].filter(Boolean).join(" — ") || "Bill"
  const total = money.home ? `Total ${money.bill(split.totalInCents)} (${money.owed(split.totalInCents)} charged)` : `Total ${money.bill(split.totalInCents)}`
  const lines = [title, total, ""]

  const payer = receipt.people.find((p) => p.id === settlement.payerId)
  if (payer) lines.push(`${payer.name} paid. What everyone owes them:`)
  else lines.push("What everyone owes:")

  for (const entry of settlement.entries) {
    if (entry.status === "payer") continue
    const note =
      entry.status === "paid"
        ? " (paid ✓)"
        : entry.status === "partly-paid"
          ? ` (paid ${money.owed(entry.paidInCents)}, ${money.owed(entry.outstandingInCents)} to go)`
          : entry.status === "overpaid"
            ? ` (overpaid — owed ${money.owed(-entry.outstandingInCents)} back)`
            : ""
    lines.push(`• ${entry.name}: ${money.share(entry.personId, entry.shareInCents)}${note}`)
  }
  if (payer) {
    const own = settlement.entries.find((e) => e.status === "payer")
    if (own) lines.push(`(${payer.name}'s own share: ${money.share(own.personId, own.shareInCents)})`)
  }

  if (split.unallocated.totalInCents !== 0) {
    lines.push("", `Still unclaimed: ${money.bill(split.unallocated.totalInCents)}`)
  }
  if (link) lines.push("", `Claim your items: ${link}`)
  return lines.join("\n")
}
