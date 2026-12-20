"use client"

import { useEffect, useMemo, useState, type MutableRefObject } from "react"
import { Plus, Trash2 } from "lucide-react"
import type { Receipt } from "@/lib/types"
import type { Op } from "@/lib/split/ops"
import type { DispatchResult } from "@/lib/client/bill-sync"
import { useMoney } from "./money"
import { generateId } from "@/lib/id"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { fieldClass, MoneyInput, Rule, SectionTitle } from "./primitives"
import { CurrencySettings } from "./currency-settings"

type ItemDraft = { id: string; name: string; quantity: string; cents: number | null; isNew?: boolean }
type AdjustmentDraft = { id: string; name: string; cents: number | null; isNew?: boolean }

export type EditDraft = {
  businessName: string
  billName: string
  items: ItemDraft[]
  adjustments: AdjustmentDraft[]
}

export function draftFromReceipt(receipt: Receipt): EditDraft {
  return {
    businessName: receipt.metadata.businessName ?? "",
    billName: receipt.billName ?? "",
    items: receipt.lineItems.map((i) => ({ id: i.id, name: i.name, quantity: String(i.quantity), cents: i.totalPriceInCents })),
    adjustments: receipt.adjustments.map((a) => ({ id: a.id, name: a.name, cents: a.amountInCents })),
  }
}

function parseQuantity(text: string): number | null {
  const n = Number(text.trim())
  return Number.isFinite(n) && n > 0 && n <= 10_000 ? n : null
}

export type DraftProblem = { id: string; message: string }

/** Validate a draft and turn it into ops. Blank new rows are ignored rather than rejected. */
export function opsFromDraft(receipt: Receipt, draft: EditDraft): { ops: Op[]; problems: DraftProblem[] } {
  const problems: DraftProblem[] = []
  const isBlank = (row: { name: string; cents: number | null; isNew?: boolean }) => row.isNew && !row.name.trim() && (row.cents === null || row.cents === 0)

  const lineItems = draft.items.filter((row) => !isBlank(row)).flatMap((row) => {
    const quantity = parseQuantity(row.quantity)
    if (!row.name.trim()) problems.push({ id: row.id, message: "Give every item a name." })
    if (quantity === null) problems.push({ id: row.id, message: "Quantity must be more than 0." })
    if (row.cents === null) problems.push({ id: row.id, message: "Enter a price for every item." })
    if (!row.name.trim() || quantity === null || row.cents === null) return []
    return [{ id: row.id, name: row.name.trim(), quantity, totalPriceInCents: row.cents }]
  })
  const adjustments = draft.adjustments.filter((row) => !isBlank(row)).flatMap((row) => {
    if (!row.name.trim()) problems.push({ id: row.id, message: "Give every charge a name." })
    if (row.cents === null) problems.push({ id: row.id, message: "Enter an amount for every charge." })
    if (!row.name.trim() || row.cents === null) return []
    return [{ id: row.id, name: row.name.trim(), amountInCents: row.cents }]
  })

  const ops: Op[] = []
  const itemsChanged =
    JSON.stringify(lineItems) !== JSON.stringify(receipt.lineItems.map((i) => ({ id: i.id, name: i.name, quantity: i.quantity, totalPriceInCents: i.totalPriceInCents }))) ||
    JSON.stringify(adjustments) !== JSON.stringify(receipt.adjustments.map((a) => ({ id: a.id, name: a.name, amountInCents: a.amountInCents })))
  if (itemsChanged) ops.push({ type: "items.replace", lineItems, adjustments })

  const businessName = draft.businessName.trim()
  const billName = draft.billName.trim()
  if (businessName !== (receipt.metadata.businessName ?? "") || billName !== (receipt.billName ?? "")) {
    ops.push({ type: "bill.update", businessName, billName })
  }
  return { ops, problems }
}

/**
 * Owner-only: fix what the scanner got wrong. Removing an item drops its claims, so the
 * row says how many people that affects before you save.
 */
export function EditItems({
  receipt,
  dispatch,
  notify,
  onDone,
  onDirtyChange,
  saveRef,
}: {
  receipt: Receipt
  dispatch: (...ops: Op[]) => DispatchResult
  notify?: (message: string) => void
  /** `saved` is true when something actually changed. */
  onDone: (saved: boolean) => void
  /** Told whenever the draft starts or stops differing from the bill. */
  onDirtyChange?: (dirty: boolean) => void
  /** Lets the screen save from its "unsaved changes" prompt. Returns whether it saved. */
  saveRef?: MutableRefObject<(() => boolean) | null>
}) {
  const money = useMoney()
  const [draft, setDraft] = useState<EditDraft>(() => draftFromReceipt(receipt))
  const [error, setError] = useState<string | null>(null)
  const [showProblems, setShowProblems] = useState(false)
  const { ops, problems } = useMemo(() => opsFromDraft(receipt, draft), [receipt, draft])
  const problemIds = new Set(problems.map((p) => p.id))
  const locked = Boolean(receipt.isSettled)

  const itemsTotal = draft.items.reduce((sum, i) => sum + (i.cents ?? 0), 0)
  const total = itemsTotal + draft.adjustments.reduce((sum, a) => sum + (a.cents ?? 0), 0)
  const printed = receipt.metadata.totalInCents
  const mismatch = printed > 0 && total !== printed

  const claimsOn = (id: string) => {
    const item = receipt.lineItems.find((i) => i.id === id)
    const adj = receipt.adjustments.find((a) => a.id === id)
    return (item?.splitting?.portions.length ?? 0) + (item?.splitting?.amounts?.length ?? 0) + (adj?.splitting.portions?.length ?? 0) + (adj?.splitting.amounts?.length ?? 0)
  }
  const removedWithClaims = [...receipt.lineItems, ...receipt.adjustments].filter(
    (line) => claimsOn(line.id) > 0 && !draft.items.some((i) => i.id === line.id) && !draft.adjustments.some((a) => a.id === line.id)
  )

  const updateItem = (id: string, patch: Partial<ItemDraft>) => setDraft((d) => ({ ...d, items: d.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }))
  const updateAdjustment = (id: string, patch: Partial<AdjustmentDraft>) =>
    setDraft((d) => ({ ...d, adjustments: d.adjustments.map((a) => (a.id === id ? { ...a, ...patch } : a)) }))

  const dirty = ops.length > 0 || problems.length > 0
  useEffect(() => {
    onDirtyChange?.(dirty)
  }, [dirty, onDirtyChange])
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange])

  const save = (): boolean => {
    if (problems.length > 0) {
      setShowProblems(true)
      return false
    }
    if (ops.length === 0) {
      onDone(false)
      return true
    }
    const result = dispatch(...ops)
    if (result.ok) onDone(true)
    else setError(result.error)
    return result.ok
  }
  useEffect(() => {
    if (!saveRef) return
    saveRef.current = save
    return () => {
      saveRef.current = null
    }
  })

  if (locked) {
    return (
      <div className="space-y-8 px-4 pb-10 pt-5">
        <p className="text-center text-base text-subtle">This bill is finalised. Reopen splits from Summary to edit items.</p>
        <CurrencySettings receipt={receipt} dispatch={dispatch} notify={notify} />
      </div>
    )
  }

  return (
    <div className="space-y-8 px-4 pb-10 pt-5">
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block text-[15px] font-medium">
          Venue
          <input
            value={draft.businessName}
            maxLength={80}
            onChange={(e) => setDraft((d) => ({ ...d, businessName: e.target.value }))}
            className={cn(fieldClass, "mt-1.5 font-normal")}
          />
        </label>
        <label className="block text-[15px] font-medium">
          Bill name
          <input
            value={draft.billName}
            maxLength={80}
            placeholder="e.g. Friday dinner"
            onChange={(e) => setDraft((d) => ({ ...d, billName: e.target.value }))}
            className={cn(fieldClass, "mt-1.5 font-normal")}
          />
        </label>
      </section>

      <section aria-label="Edit items">
        <SectionTitle>Items</SectionTitle>
        <ul className="mt-2">
          {draft.items.map((row, index) => (
            <li
              key={row.id}
              className={cn(
                "border-b border-dashed border-ink/25 py-3",
                showProblems && problemIds.has(row.id) && "-mx-2 border-transparent bg-danger/10 px-2"
              )}
            >
              <input
                aria-label={`Item ${index + 1} name`}
                value={row.name}
                maxLength={120}
                placeholder="Item name"
                autoComplete="off"
                onChange={(e) => updateItem(row.id, { name: e.target.value })}
                className={fieldClass}
              />
              <div className="mt-2 flex items-center gap-2">
                <label className="flex items-center gap-2 text-[13px] text-subtle">
                  Qty
                  <input
                    aria-label={`Item ${index + 1} quantity`}
                    inputMode="decimal"
                    value={row.quantity}
                    onChange={(e) => updateItem(row.id, { quantity: e.target.value })}
                    className={cn(fieldClass, "w-14 px-1 text-center tabular-nums", parseQuantity(row.quantity) === null && "border-danger")}
                  />
                </label>
                <span className="flex-1" />
                <MoneyInput className="w-36" label={`Item ${index + 1} price`} cents={row.cents} onChange={(cents) => updateItem(row.id, { cents })} />
                <button
                  type="button"
                  aria-label={`Remove ${row.name || `item ${index + 1}`}`}
                  onClick={() => setDraft((d) => ({ ...d, items: d.items.filter((i) => i.id !== row.id) }))}
                  className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center text-subtle transition-colors hover:text-danger-text active:scale-90"
                >
                  <Trash2 className="h-[18px] w-[18px]" />
                </button>
              </div>
            </li>
          ))}
        </ul>
        <Button
          variant="ghost"
          size="sm"
          className="-ml-3 mt-2 text-brand-text"
          onClick={() => setDraft((d) => ({ ...d, items: [...d.items, { id: generateId(), name: "", quantity: "1", cents: null, isNew: true }] }))}
        >
          <Plus /> Add item
        </Button>
      </section>

      <section aria-label="Edit charges and discounts">
        <SectionTitle>Tax, tips, fees and discounts</SectionTitle>
        <p className="mt-1 text-[15px] text-subtle">Use a negative amount for a discount.</p>
        <ul className="mt-2">
          {draft.adjustments.map((row, index) => (
            <li
              key={row.id}
              className={cn(
                "border-b border-dashed border-ink/25 py-3",
                showProblems && problemIds.has(row.id) && "-mx-2 border-transparent bg-danger/10 px-2"
              )}
            >
              <input
                aria-label={`Charge ${index + 1} name`}
                value={row.name}
                maxLength={120}
                placeholder="e.g. Tip"
                autoComplete="off"
                onChange={(e) => updateAdjustment(row.id, { name: e.target.value })}
                className={fieldClass}
              />
              <div className="mt-2 flex items-center justify-end gap-2">
                <MoneyInput className="w-36" label={`Charge ${index + 1} amount`} cents={row.cents} onChange={(cents) => updateAdjustment(row.id, { cents })} />
                <button
                  type="button"
                  aria-label={`Remove ${row.name || `charge ${index + 1}`}`}
                  onClick={() => setDraft((d) => ({ ...d, adjustments: d.adjustments.filter((a) => a.id !== row.id) }))}
                  className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center text-subtle transition-colors hover:text-danger-text active:scale-90"
                >
                  <Trash2 className="h-[18px] w-[18px]" />
                </button>
              </div>
            </li>
          ))}
        </ul>
        <Button
          variant="ghost"
          size="sm"
          className="-ml-3 mt-2 text-brand-text"
          onClick={() => setDraft((d) => ({ ...d, adjustments: [...d.adjustments, { id: generateId(), name: "", cents: null, isNew: true }] }))}
        >
          <Plus /> Add tax, tip or discount
        </Button>
      </section>

      <section className="text-[15px]">
        <Rule double />
        <div className="flex items-baseline justify-between py-3">
          <span className="text-lg font-bold uppercase tracking-[0.06em]">New total</span>
          <span className="text-xl font-bold tabular-nums">{money.bill(total)}</span>
        </div>
        <Rule double />
        {mismatch && (
          <p className="mt-2 text-[15px] text-subtle">
            The receipt says {money.bill(printed)}, which is {money.bill(Math.abs(total - printed))} {total > printed ? "less" : "more"}. Check for a missed or doubled line.
          </p>
        )}
        {removedWithClaims.length > 0 && (
          <p className="mt-2 text-[15px] text-subtle">
            Removing {removedWithClaims.map((l) => l.name || "an untitled line").join(", ")} also removes what people claimed on {removedWithClaims.length === 1 ? "it" : "them"}.
          </p>
        )}
        {showProblems && problems.length > 0 && (
          <p role="alert" className="mt-2 text-[15px] font-medium text-danger-text">
            {problems[0].message}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-2 text-[15px] font-medium text-danger-text">
            {error}
          </p>
        )}
      </section>

      <div className="flex gap-2">
        <Button variant="ghost" className="flex-1" onClick={() => (setDraft(draftFromReceipt(receipt)), setShowProblems(false), onDone(false))}>
          Cancel
        </Button>
        <Button className="flex-1" onClick={save} disabled={ops.length === 0 && problems.length === 0}>
          Save changes
        </Button>
      </div>

      <Rule />
      <CurrencySettings receipt={receipt} dispatch={dispatch} notify={notify} />
    </div>
  )
}
