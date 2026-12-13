import type { Receipt } from "@/lib/types"
import { formatCurrency } from "@/lib/money"
import type { SplitResult } from "./engine"
import type { Settlement } from "./settlement"

/** Plain-text summary for pasting into a group chat. */
export function summaryText(receipt: Receipt, split: SplitResult, settlement: Settlement, link?: string): string {
  const title = [receipt.metadata.businessName, receipt.billName].filter(Boolean).join(" — ") || "Bill"
  const lines = [title, `Total ${formatCurrency(split.totalInCents)}`, ""]

  const payer = receipt.people.find((p) => p.id === settlement.payerId)
  if (payer) lines.push(`${payer.name} paid. What everyone owes them:`)
  else lines.push("What everyone owes:")

  for (const entry of settlement.entries) {
    if (entry.status === "payer") continue
    const note =
      entry.status === "paid"
        ? " (paid ✓)"
        : entry.status === "partly-paid"
          ? ` (paid ${formatCurrency(entry.paidInCents)}, ${formatCurrency(entry.outstandingInCents)} to go)`
          : entry.status === "overpaid"
            ? ` (overpaid — owed ${formatCurrency(-entry.outstandingInCents)} back)`
            : ""
    lines.push(`• ${entry.name}: ${formatCurrency(entry.shareInCents)}${note}`)
  }
  if (payer) {
    const own = settlement.entries.find((e) => e.status === "payer")
    if (own) lines.push(`(${payer.name}'s own share: ${formatCurrency(own.shareInCents)})`)
  }

  if (split.unallocated.totalInCents !== 0) {
    lines.push("", `Still unclaimed: ${formatCurrency(split.unallocated.totalInCents)}`)
  }
  if (link) lines.push("", `Claim your items: ${link}`)
  return lines.join("\n")
}
