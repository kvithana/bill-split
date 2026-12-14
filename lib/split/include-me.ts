import type { Person, Receipt } from "@/lib/types"
import { findPersonByName } from "./normalize"

/**
 * Starts a new bill with you on it, as the one who paid. If someone with your name is
 * already on the bill, that's you: no duplicate is added. Leaves an existing payer alone.
 */
export function includeMe(receipt: Receipt, name: string, newId: () => string): { receipt: Receipt; me: Person | null } {
  const trimmed = name.trim().slice(0, 60)
  if (!trimmed) return { receipt, me: null }

  const existing = findPersonByName(receipt.people, trimmed)
  const me = existing ?? { id: newId(), name: trimmed }
  const people = existing ? receipt.people : [me, ...receipt.people]
  const paidBy = receipt.metadata.paidBy && people.some((p) => p.id === receipt.metadata.paidBy) ? receipt.metadata.paidBy : me.id

  return { receipt: { ...receipt, people, metadata: { ...receipt.metadata, paidBy } }, me }
}
