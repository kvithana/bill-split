"use client"

import { useMemo, useState } from "react"
import { Check, Lock, UserPlus } from "lucide-react"
import type { Receipt } from "@/lib/types"
import { formatCurrency } from "@/lib/money"
import { allocationFor, computeSplit } from "@/lib/split/engine"
import {
  applyOp,
  type AdjustmentSplittingInput,
  type ItemSplittingInput,
  type Role,
} from "@/lib/split/ops"
import type { DispatchResult } from "@/lib/client/bill-sync"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { MoneyInput, PersonAvatar, Segmented, Sheet, Stepper } from "./primitives"

type Method = "units" | "shares" | "exact" | "proportional" | "equal"

type Draft = {
  method: Method
  portions: Record<string, number>
  amounts: Record<string, number | null>
}

const ITEM_HINTS: Record<string, string> = {
  units: "Each person takes some of them. Anything nobody takes stays unclaimed.",
  shares: "Everyone ticked splits the whole price. Use + to give someone a bigger share.",
  exact: "Type what each person pays. Whatever is left stays unclaimed.",
}

const ADJUSTMENT_HINTS: Record<string, string> = {
  proportional: "Everyone pays in line with what their items cost. Fair for tips and surcharges.",
  equal: "Everyone on the bill pays the same.",
  shares: "Only the people you tick pay. Use + to give someone a bigger share.",
  exact: "Type what each person pays.",
}

function draftFrom(receipt: Receipt, targetId: string): { draft: Draft; kind: "item" | "adjustment"; name: string; total: number; quantity: number } {
  const item = receipt.lineItems.find((i) => i.id === targetId)
  if (item) {
    const method = item.splitting?.method ?? "units"
    return {
      kind: "item",
      name: item.name,
      total: item.totalPriceInCents,
      quantity: item.quantity,
      draft: {
        // For a single item "by quantity" and "shared" behave the same; show the simpler one.
        method: method === "units" && item.quantity <= 1 ? "shares" : method,
        portions: Object.fromEntries((item.splitting?.portions ?? []).map((p) => [p.personId, p.portions])),
        amounts: Object.fromEntries((item.splitting?.amounts ?? []).map((a) => [a.personId, a.amountInCents])),
      },
    }
  }
  const adj = receipt.adjustments.find((a) => a.id === targetId)
  if (!adj) throw new Error(`Unknown line ${targetId}`)
  return {
    kind: "adjustment",
    name: adj.name,
    total: adj.amountInCents,
    quantity: 1,
    draft: {
      method: adj.splitting.method,
      portions: Object.fromEntries((adj.splitting.portions ?? []).map((p) => [p.personId, p.portions])),
      amounts: Object.fromEntries((adj.splitting.amounts ?? []).map((a) => [a.personId, a.amountInCents])),
    },
  }
}

export function toSplitting(draft: Draft): ItemSplittingInput | AdjustmentSplittingInput {
  const portions = Object.entries(draft.portions)
    .filter(([, n]) => n > 0)
    .map(([personId, portions]) => ({ personId, portions }))
  const amounts = Object.entries(draft.amounts)
    .filter((entry): entry is [string, number] => entry[1] !== null && entry[1] !== 0)
    .map(([personId, amountInCents]) => ({ personId, amountInCents }))
  switch (draft.method) {
    case "units":
    case "shares":
      return { method: draft.method, portions }
    case "exact":
      return { method: "exact", amounts }
    case "proportional":
    case "equal":
      return { method: draft.method }
  }
}

export function SplitEditor({
  receipt,
  targetId,
  role,
  meId,
  onSave,
  onAddPerson,
  onClose,
}: {
  receipt: Receipt
  targetId: string
  role: Role
  meId: string | null
  onSave: (splitting: ItemSplittingInput | AdjustmentSplittingInput) => DispatchResult
  onAddPerson: (name: string) => DispatchResult
  onClose: () => void
}) {
  const initial = useMemo(() => draftFrom(receipt, targetId), [receipt, targetId])
  const [draft, setDraft] = useState<Draft>(initial.draft)
  const [newName, setNewName] = useState("")
  const [addError, setAddError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const locked = Boolean(receipt.isSettled)
  const { kind, name, total, quantity } = initial

  const people = useMemo(
    () => [...receipt.people].sort((a, b) => (a.id === meId ? -1 : b.id === meId ? 1 : 0)),
    [receipt.people, meId]
  )

  const splitting = toSplitting(draft)
  const preview = useMemo(() => {
    if (locked) return { error: null, allocation: allocationFor(computeSplit(receipt), targetId) }
    const result = applyOp(receipt, { type: "split.set", targetId, splitting }, { role, now: "" })
    if (!result.ok) return { error: result.error.message, allocation: allocationFor(computeSplit(receipt), targetId) }
    return { error: null, allocation: allocationFor(computeSplit(result.receipt), targetId) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- splitting is derived from draft
  }, [receipt, targetId, role, draft, locked])

  const changed = JSON.stringify(toSplitting(initial.draft)) !== JSON.stringify(splitting)
  const amountFor = (personId: string) => preview.allocation?.byPerson[personId] ?? 0

  const methodOptions =
    kind === "item"
      ? [
          ...(quantity > 1 ? [{ value: "units" as Method, label: `By qty (${quantity})`, hint: ITEM_HINTS.units }] : []),
          { value: "shares" as Method, label: "Shared", hint: ITEM_HINTS.shares },
          { value: "exact" as Method, label: "Exact $", hint: ITEM_HINTS.exact },
        ]
      : [
          { value: "proportional" as Method, label: "By spend", hint: ADJUSTMENT_HINTS.proportional },
          { value: "equal" as Method, label: "Evenly", hint: ADJUSTMENT_HINTS.equal },
          { value: "shares" as Method, label: "Chosen", hint: ADJUSTMENT_HINTS.shares },
          { value: "exact" as Method, label: "Exact $", hint: ADJUSTMENT_HINTS.exact },
        ]

  const setPortion = (personId: string, n: number) =>
    setDraft((d) => ({ ...d, portions: { ...d.portions, [personId]: n } }))
  const setAmount = (personId: string, cents: number | null) =>
    setDraft((d) => ({ ...d, amounts: { ...d.amounts, [personId]: cents } }))
  const selectEveryone = (on: boolean) =>
    setDraft((d) => ({
      ...d,
      portions: Object.fromEntries(receipt.people.map((p) => [p.id, on ? Math.max(1, d.portions[p.id] ?? 0) : 0])),
    }))

  const claimedUnits = Object.values(draft.portions).reduce((s, n) => s + n, 0)
  const exactSum = Object.values(draft.amounts).reduce<number>((s, n) => s + (n ?? 0), 0)

  const status = (() => {
    const unclaimed = preview.allocation?.unallocatedInCents ?? 0
    switch (draft.method) {
      case "units":
        return `${Math.min(claimedUnits, quantity)} of ${quantity} taken${unclaimed ? ` · ${formatCurrency(unclaimed)} unclaimed` : ""}`
      case "shares": {
        const n = Object.values(draft.portions).filter((x) => x > 0).length
        return n === 0 ? "Nobody yet — tick who shared it" : `Split between ${n} ${n === 1 ? "person" : "people"}`
      }
      case "exact":
        return total - exactSum === 0 ? "Fully assigned" : `${formatCurrency(total - exactSum)} left to assign`
      default:
        return receipt.people.length === 0 ? "Add people to split this" : unclaimed ? `${formatCurrency(unclaimed)} waits on unclaimed items` : "Fully assigned"
    }
  })()

  const handleSave = () => {
    const result = onSave(splitting)
    if (result.ok) onClose()
    else setSaveError(result.error)
  }

  const handleAdd = () => {
    const trimmed = newName.trim()
    if (!trimmed) return
    const result = onAddPerson(trimmed)
    if (result.ok) {
      setNewName("")
      setAddError(null)
    } else setAddError(result.error)
  }

  return (
    <Sheet title={name || (kind === "item" ? "Item" : "Charge")} subtitle={`${formatCurrency(total)}${kind === "item" && quantity > 1 ? ` · ${quantity} × ${formatCurrency(Math.round(total / quantity))}` : ""}`}>
      {locked && (
        <p className="mt-3 flex items-center gap-2 rounded-sm bg-gray-100 px-3 py-2 text-xs text-gray-600">
          <Lock className="h-3.5 w-3.5" /> This bill is finalised, so splits are read-only.
        </p>
      )}

      <div className="mt-4">
        <Segmented
          label="How to split"
          value={draft.method}
          options={methodOptions}
          onChange={(method) => setDraft((d) => ({ ...d, method }))}
          disabled={locked}
        />
      </div>

      {draft.method === "shares" && receipt.people.length > 1 && !locked && (
        <div className="mt-3 flex gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => selectEveryone(true)}>
            Everyone
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => selectEveryone(false)}>
            Clear
          </Button>
        </div>
      )}

      <ul className="mt-3 max-h-[45dvh] divide-y divide-dashed divide-gray-200 overflow-y-auto" aria-label="People">
        {people.length === 0 && <li className="py-4 text-center text-xs text-gray-500">Nobody on this bill yet — add someone below.</li>}
        {people.map((person) => {
          const isMe = person.id === meId
          const ticked = (draft.portions[person.id] ?? 0) > 0
          return (
            <li key={person.id} className={cn("flex items-center gap-2 py-2", isMe && "bg-amber-50/60")}>
              {draft.method === "shares" ? (
                <button
                  type="button"
                  aria-pressed={ticked}
                  disabled={locked}
                  onClick={() => setPortion(person.id, ticked ? 0 : 1)}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded border", ticked ? "border-black bg-black text-white" : "border-gray-300")}>
                    {ticked && <Check className="h-3.5 w-3.5" />}
                  </span>
                  <PersonAvatar people={receipt.people} personId={person.id} size="sm" />
                  <span className="truncate text-sm">{person.name}{isMe && <span className="ml-1 text-xs text-gray-400">(you)</span>}</span>
                </button>
              ) : (
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <PersonAvatar people={receipt.people} personId={person.id} size="sm" />
                  <span className="truncate text-sm">{person.name}{isMe && <span className="ml-1 text-xs text-gray-400">(you)</span>}</span>
                </div>
              )}

              {draft.method === "units" && (
                <Stepper label={`${person.name}'s quantity`} value={draft.portions[person.id] ?? 0} onChange={(n) => setPortion(person.id, n)} disabled={locked} />
              )}
              {draft.method === "shares" && ticked && (
                <Stepper label={`${person.name}'s shares`} min={1} value={draft.portions[person.id] ?? 1} onChange={(n) => setPortion(person.id, n)} disabled={locked} />
              )}
              {draft.method === "exact" && (
                <MoneyInput
                  className="w-24"
                  label={`${person.name}'s amount`}
                  cents={draft.amounts[person.id] ?? null}
                  onChange={(cents) => setAmount(person.id, cents)}
                />
              )}

              <span className={cn("w-16 shrink-0 text-right font-mono text-sm tabular-nums", amountFor(person.id) === 0 && "text-gray-300")}>
                {formatCurrency(amountFor(person.id))}
              </span>
            </li>
          )
        })}
      </ul>

      {!locked && (
        <form
          className="mt-2 flex items-center gap-2 border-t border-dashed border-gray-200 pt-3"
          onSubmit={(e) => {
            e.preventDefault()
            handleAdd()
          }}
        >
          <UserPlus className="h-4 w-4 shrink-0 text-gray-400" />
          <input
            aria-label="New person's name"
            placeholder="Add someone…"
            value={newName}
            maxLength={60}
            onChange={(e) => {
              setNewName(e.target.value)
              setAddError(null)
            }}
            className="h-9 min-w-0 flex-1 rounded-sm border border-gray-300 px-2 text-sm outline-none focus:ring-2 focus:ring-black/20"
          />
          <Button type="submit" size="sm" variant="outline" disabled={!newName.trim()}>
            Add
          </Button>
        </form>
      )}
      {addError && <p role="alert" className="mt-1 text-xs text-red-600">{addError}</p>}

      <div className="mt-3 flex items-center justify-between border-t border-dashed border-gray-300 pt-3 text-xs">
        <span className={cn(preview.error ? "text-red-600" : "text-gray-500")} role={preview.error ? "alert" : undefined}>
          {preview.error ?? status}
        </span>
      </div>
      {saveError && <p role="alert" className="mt-1 text-xs text-red-600">{saveError}</p>}

      <div className="mt-4 flex gap-2">
        <Button type="button" variant="ghost" className="flex-1" onClick={onClose}>
          {locked ? "Close" : "Cancel"}
        </Button>
        {!locked && (
          <Button type="button" className="flex-1" onClick={handleSave} disabled={!changed || !!preview.error}>
            Save split
          </Button>
        )}
      </div>
    </Sheet>
  )
}
