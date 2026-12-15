"use client"

import { useMemo, useState } from "react"
import { Check, Lock, UserPlus } from "lucide-react"
import type { Receipt } from "@/lib/types"
import { useMoney } from "./money"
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
import { colorFor, fieldClass, MoneyInput, PenTick, PersonTag, Segmented, Sheet, Stepper } from "./primitives"

type Method = "units" | "shares" | "exact" | "proportional" | "equal"

type Draft = {
  method: Method
  portions: Record<string, number>
  amounts: Record<string, number | null>
}

const ITEM_HINTS: Record<string, string> = {
  units: "Say how many each person had. Any left over stay unclaimed.",
  shares: "Everyone ticked splits the price. Use + to give someone a bigger share.",
  exact: "Type what each person pays. Anything left stays unclaimed.",
}

const ADJUSTMENT_HINTS: Record<string, string> = {
  proportional: "Each person pays in line with what their items cost. Fair for tips and surcharges.",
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

/** Whether a split is just "who had it" (one each, or counts for a multi-item line), so the quick view fits. */
function isSimple(draft: Draft, kind: "item" | "adjustment", quantity: number): boolean {
  if (kind !== "item") return false
  if (quantity > 1) return draft.method === "units"
  return draft.method === "shares" && Object.values(draft.portions).every((n) => n <= 1)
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
  const money = useMoney()
  const initial = useMemo(() => draftFrom(receipt, targetId), [receipt, targetId])
  const [draft, setDraft] = useState<Draft>(initial.draft)
  const [newName, setNewName] = useState("")
  const [addingPerson, setAddingPerson] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const locked = Boolean(receipt.isSettled)
  const { kind, name, total, quantity } = initial
  // Items open on "who had this?", where each tap applies at once. Uneven splits get the full editor.
  const [quick, setQuick] = useState(() => isSimple(initial.draft, kind, quantity))
  const [cameFromQuick, setCameFromQuick] = useState(false)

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
          // Counts are the quick view's job; this editor is for uneven splits.
          ...(draft.method === "units" && !cameFromQuick ? [{ value: "units" as Method, label: "By count", hint: ITEM_HINTS.units }] : []),
          { value: "shares" as Method, label: "Shared", hint: ITEM_HINTS.shares },
          { value: "exact" as Method, label: "Amounts", hint: ITEM_HINTS.exact },
        ]
      : [
          { value: "proportional" as Method, label: "By spend", hint: ADJUSTMENT_HINTS.proportional },
          { value: "equal" as Method, label: "Evenly", hint: ADJUSTMENT_HINTS.equal },
          { value: "shares" as Method, label: "Chosen", hint: ADJUSTMENT_HINTS.shares },
          { value: "exact" as Method, label: "Amounts", hint: ADJUSTMENT_HINTS.exact },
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
        return `${Math.min(claimedUnits, quantity)} of ${quantity} taken${unclaimed ? ` · ${money.bill(unclaimed)} unclaimed` : ""}`
      case "shares": {
        const ids = Object.keys(draft.portions).filter((id) => draft.portions[id] > 0)
        if (ids.length === 0) return "Nobody yet. Tap who had it."
        if (ids.length === 1) return `Just ${receipt.people.find((p) => p.id === ids[0])?.name ?? "one person"}`
        return `Split between ${ids.length} people`
      }
      case "exact":
        return total - exactSum === 0 ? "Fully assigned" : `${money.bill(total - exactSum)} left to assign`
      default:
        return receipt.people.length === 0 ? "Add people to split this" : unclaimed ? `${money.bill(unclaimed)} waits on unclaimed items` : "Fully assigned"
    }
  })()

  /** Quick view: apply each change straight away. */
  const commit = (next: Draft) => {
    setDraft(next)
    const result = onSave(toSplitting(next))
    setSaveError(result.ok ? null : result.error)
  }
  const toggle = (personId: string) => {
    const on = (draft.portions[personId] ?? 0) > 0
    commit({ ...draft, method: quantity > 1 ? "units" : "shares", portions: { ...draft.portions, [personId]: on ? 0 : 1 } })
  }
  const everyoneTicked = receipt.people.length > 0 && receipt.people.every((p) => (draft.portions[p.id] ?? 0) > 0)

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

  const personRow = (person: (typeof people)[number]) => {
    const isMe = person.id === meId
    const ticked = (draft.portions[person.id] ?? 0) > 0
    const nameEl = (
      <span className="flex min-w-0 items-baseline gap-1 text-base">
        <PersonTag people={receipt.people} personId={person.id} className="h-7 px-2 text-[15px]" />
        {isMe && <span className="shrink-0 text-subtle">(you)</span>}
      </span>
    )
    return (
      <li key={person.id} className="flex min-h-[60px] items-center gap-3 py-2">
        {draft.method === "shares" ? (
          <button
            type="button"
            aria-pressed={ticked}
            disabled={locked}
            onClick={() => setPortion(person.id, ticked ? 0 : 1)}
            className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left"
          >
            <span className={cn("relative flex h-[22px] w-[22px] shrink-0 items-center justify-center border-2 border-ink transition-colors")}>
              {ticked && <PenTick className="absolute -left-1 -top-2.5 h-8 w-8 text-brand-text" />}
            </span>
            {nameEl}
          </button>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {nameEl}
          </div>
        )}

        {draft.method === "units" && (
          <Stepper label={`${person.name}'s quantity`} value={draft.portions[person.id] ?? 0} onChange={(n) => setPortion(person.id, n)} disabled={locked} />
        )}
        {draft.method === "shares" && ticked && (
          <Stepper label={`${person.name}'s shares`} min={1} value={draft.portions[person.id] ?? 1} onChange={(n) => setPortion(person.id, n)} disabled={locked} />
        )}
        {draft.method === "exact" && (
          <MoneyInput className="w-28" label={`${person.name}'s amount`} cents={draft.amounts[person.id] ?? null} onChange={(cents) => setAmount(person.id, cents)} />
        )}
        {draft.method !== "exact" && (
          <span className={cn("w-[4.5rem] shrink-0 text-right text-[15px] tabular-nums", amountFor(person.id) === 0 ? "text-subtle/60" : "font-medium")}>
            {money.bill(amountFor(person.id))}
          </span>
        )}
      </li>
    )
  }

  const addForm = !locked && !addingPerson ? (
    <button type="button" onClick={() => setAddingPerson(true)} className="flex h-11 items-center gap-2 text-[15px] text-subtle hover:text-ink">
      <UserPlus className="h-4 w-4" /> Add someone
    </button>
  ) : !locked && (
    <form
      className="mt-1 flex items-center gap-2 pt-2"
      onSubmit={(e) => {
        e.preventDefault()
        handleAdd()
      }}
    >
      <input
        aria-label="New person's name"
        placeholder="Add someone"
        value={newName}
        maxLength={60}
        enterKeyHint="done"
        autoFocus
        onChange={(e) => {
          setNewName(e.target.value)
          setAddError(null)
        }}
        onBlur={() => !newName.trim() && setAddingPerson(false)}
        className={fieldClass}
      />
      <Button type="submit" variant="secondary" disabled={!newName.trim()}>
        <UserPlus /> Add
      </Button>
    </form>
  )

  if (quick) {
    return (
      <Sheet title={name || "Item"} subtitle={`${money.bill(total)}${quantity > 1 ? ` · ${quantity} at ${money.bill(Math.round(total / quantity))} each` : ""}`}>
        {locked && (
          <p className="mt-4 flex items-center gap-2 text-[15px] text-subtle">
            <Lock className="h-4 w-4 shrink-0" /> This bill is finalised, so splits are read-only.
          </p>
        )}
        <div className="mt-5 flex items-baseline justify-between">
          <h3 className="caps text-[13px] font-bold">Who had {quantity > 1 ? "these" : "this"}?</h3>
          {quantity <= 1 && receipt.people.length > 1 && !locked && (
            <button
              type="button"
              className="h-11 text-[13px] font-semibold uppercase tracking-[0.08em] text-brand-text"
              onClick={() => commit({ ...draft, method: "shares", portions: Object.fromEntries(receipt.people.map((p) => [p.id, everyoneTicked ? 0 : 1])) })}
            >
              {everyoneTicked ? "Clear" : "Everyone"}
            </button>
          )}
        </div>

        <ul className="max-h-[46dvh] overflow-y-auto" aria-label="People">
          {people.length === 0 && <li className="py-6 text-center text-[15px] text-subtle">Nobody on this bill yet. Add someone below.</li>}
          {people.map((person) => {
            const count = draft.portions[person.id] ?? 0
            const ticked = count > 0
            const othersTook = claimedUnits - count
            return (
              <li key={person.id} className="flex min-h-[56px] items-center gap-2">
                <button
                  type="button"
                  aria-pressed={ticked}
                  disabled={locked}
                  onClick={() => toggle(person.id)}
                  className="group flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <span className="relative h-5 w-5 shrink-0 border-2 border-ink transition-transform duration-150 group-active:scale-90">
                    {ticked && <PenTick className="absolute -left-1 -top-2.5 h-7 w-7" color={colorFor(receipt.people, person.id)} />}
                  </span>
                  <PersonTag people={receipt.people} personId={person.id} className={cn("transition-opacity", !ticked && "opacity-60")} />
                  {person.id === meId && <span className="shrink-0 text-[15px] text-subtle">(you)</span>}
                </button>
                {quantity > 1 && ticked && (
                  <Stepper
                    label={`${person.name}'s quantity`}
                    min={1}
                    max={Math.max(1, quantity - othersTook)}
                    value={count}
                    onChange={(n) => commit({ ...draft, method: "units", portions: { ...draft.portions, [person.id]: n } })}
                    disabled={locked}
                  />
                )}
                <span className={cn("w-[4.5rem] shrink-0 text-right text-[15px] tabular-nums", amountFor(person.id) === 0 ? "text-subtle/60" : "font-medium")}>
                  {money.bill(amountFor(person.id))}
                </span>
              </li>
            )
          })}
        </ul>
        {addForm}
        {addError && (
          <p role="alert" className="mt-2 text-sm text-danger-text">
            {addError}
          </p>
        )}

        <p className={cn("mt-4 text-[15px]", saveError ? "font-medium text-danger-text" : "text-subtle")} role={saveError ? "alert" : undefined}>
          {saveError ?? status}
        </p>

        <div className="mt-4 flex items-center gap-2">
          {!locked && (
            <Button
              type="button"
              variant="ghost"
              className="flex-1 text-subtle"
              onClick={() => {
                setCameFromQuick(true)
                setDraft((d) => ({ ...d, method: "shares", portions: Object.fromEntries(Object.entries(d.portions).map(([id, n]) => [id, n > 0 ? 1 : 0])) }))
                setQuick(false)
              }}
            >
              Split unevenly
            </Button>
          )}
          <Button type="button" className="flex-1" onClick={onClose}>
            Done
          </Button>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet
      title={name || (kind === "item" ? "Item" : "Charge")}
      subtitle={`${money.bill(total)}${kind === "item" && quantity > 1 ? ` · ${quantity} at ${money.bill(Math.round(total / quantity))} each` : ""}`}
    >
      {locked && (
        <p className="mt-4 flex items-center gap-2 rounded-xl bg-zone px-4 py-3 text-[15px]">
          <Lock className="h-4 w-4 shrink-0 text-brand-text" /> This bill is finalised, so splits are read-only.
        </p>
      )}

      <div className="mt-5">
        <Segmented label="How to split" value={draft.method} options={methodOptions} onChange={(method) => setDraft((d) => ({ ...d, method }))} disabled={locked} />
      </div>

      {draft.method === "shares" && receipt.people.length > 1 && !locked && (
        <div className="mt-3 flex gap-2">
          <Button type="button" size="sm" variant="secondary" onClick={() => selectEveryone(true)}>
            Everyone
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => selectEveryone(false)}>
            Clear
          </Button>
        </div>
      )}

      <ul className="mt-2 max-h-[42dvh] divide-y divide-line overflow-y-auto" aria-label="People">
        {people.length === 0 && <li className="py-6 text-center text-[15px] text-subtle">Nobody on this bill yet. Add someone below.</li>}
        {people.map(personRow)}
      </ul>

      {addForm}
      {addError && (
        <p role="alert" className="mt-2 text-sm text-danger-text">
          {addError}
        </p>
      )}

      <p className={cn("mt-4 text-[15px]", preview.error ? "font-medium text-danger-text" : "text-subtle")} role={preview.error ? "alert" : undefined}>
        {preview.error ?? status}
      </p>
      {saveError && (
        <p role="alert" className="mt-1 text-sm text-danger-text">
          {saveError}
        </p>
      )}

      <div className="mt-4 flex gap-2">
        <Button
          type="button"
          variant="ghost"
          className="flex-1"
          onClick={() => {
            if (!cameFromQuick) return onClose()
            // Back to "who had this?" with what's saved
            setDraft(draftFrom(receipt, targetId).draft)
            setCameFromQuick(false)
            setQuick(true)
          }}
        >
          {locked ? "Close" : cameFromQuick ? "Back" : "Cancel"}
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
