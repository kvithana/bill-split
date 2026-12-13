import type { Receipt } from "@/lib/types"
import type { SplitResult } from "./engine"

/**
 * Settling up: one person (the payer) covered the bill at the venue and everyone else
 * pays them back their share. Payments are recorded with the amount paid at the time,
 * so if a share changes afterwards we can say "paid $20, owes $3.50 more".
 */

export type SettlementStatus =
  | "payer" // covered the bill
  | "paid" // has paid their share in full
  | "owes" // nothing paid yet
  | "partly-paid" // paid, but their share has since grown
  | "overpaid" // paid, but their share has since shrunk — the payer owes them change
  | "nothing-owed" // share is $0

export type SettlementEntry = {
  personId: string
  name: string
  shareInCents: number
  paidInCents: number
  /** Positive: still owes. Negative: is owed change back. */
  outstandingInCents: number
  status: SettlementStatus
  paidAt?: string
}

export type Settlement = {
  payerId?: string
  entries: SettlementEntry[]
  /** Owed to the payer and not yet paid. */
  outstandingInCents: number
  collectedInCents: number
  /** Everyone has paid what they owe and every dollar of the bill is claimed. */
  isSettled: boolean
}

export function computeSettlement(receipt: Receipt, split: SplitResult): Settlement {
  const payerId = receipt.people.some((p) => p.id === receipt.metadata.paidBy)
    ? receipt.metadata.paidBy
    : undefined

  const entries: SettlementEntry[] = receipt.people.map((person) => {
    const share = split.people.find((p) => p.personId === person.id)?.totalInCents ?? 0
    const base = { personId: person.id, name: person.name, shareInCents: share }

    if (person.id === payerId) {
      return { ...base, paidInCents: share, outstandingInCents: 0, status: "payer" as const }
    }

    const paid = person.payment?.amountInCents ?? 0
    const outstanding = share - paid
    let status: SettlementStatus
    if (!person.payment) status = share === 0 ? "nothing-owed" : "owes"
    else if (outstanding === 0) status = "paid"
    else if (outstanding > 0) status = "partly-paid"
    else status = "overpaid"

    return {
      ...base,
      paidInCents: paid,
      outstandingInCents: outstanding,
      status,
      ...(person.payment ? { paidAt: person.payment.at } : {}),
    }
  })

  const debtors = entries.filter((e) => e.status !== "payer")
  const outstanding = debtors.reduce((s, e) => s + Math.max(0, e.outstandingInCents), 0)
  const collected = debtors.reduce((s, e) => s + e.paidInCents, 0)

  return {
    ...(payerId ? { payerId } : {}),
    entries,
    outstandingInCents: outstanding,
    collectedInCents: collected,
    isSettled:
      split.isFullyAllocated &&
      receipt.people.length > 0 &&
      debtors.every((e) => e.outstandingInCents === 0),
  }
}
