"use client"

import { useMemo, useState } from "react"
import { Plus, Trash2 } from "lucide-react"
import type { Receipt } from "@/lib/types"
import type { Op } from "@/lib/split/ops"
import type { DispatchResult } from "@/lib/client/bill-sync"
import { formatCurrency } from "@/lib/money"
import { generateId } from "@/lib/id"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { MoneyInput } from "./primitives"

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
  onDone,
}: {
  receipt: Receipt
  dispatch: (...ops: Op[]) => DispatchResult
  onDone: () => void
}) {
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

  const save = () => {
    if (problems.length > 0) {
      setShowProblems(true)
      return
    }
    if (ops.length === 0) return onDone()
    const result = dispatch(...ops)
    if (result.ok) onDone()
    else setError(result.error)
  }

  if (locked) {
    return <p className="px-3 py-8 text-center text-sm text-gray-500">This bill is finalised. Reopen splits on the Summary tab to edit items.</p>
  }

  return (
    <div className="space-y-5 px-3 py-3 font-mono">
      <section className="grid grid-cols-2 gap-2">
        <label className="text-[11px] uppercase tracking-wide text-gray-500">
          Venue
          <input
            value={draft.businessName}
            maxLength={80}
            onChange={(e) => setDraft((d) => ({ ...d, businessName: e.target.value }))}
            className="mt-1 h-9 w-full rounded-sm border border-gray-300 px-2 text-sm normal-case tracking-normal text-black outline-none focus:ring-2 focus:ring-black/20"
          />
        </label>
        <label className="text-[11px] uppercase tracking-wide text-gray-500">
          Bill name
          <input
            value={draft.billName}
            maxLength={80}
            placeholder="e.g. Friday dinner"
            onChange={(e) => setDraft((d) => ({ ...d, billName: e.target.value }))}
            className="mt-1 h-9 w-full rounded-sm border border-gray-300 px-2 text-sm normal-case tracking-normal text-black outline-none focus:ring-2 focus:ring-black/20"
          />
        </label>
      </section>

      <section aria-label="Edit items">
        <div className="grid grid-cols-[1fr_3rem_6rem_2rem] gap-1.5 pb-1 text-[11px] uppercase tracking-wide text-gray-500">
          <span>Item</span>
          <span className="text-center">Qty</span>
          <span className="text-right">Price</span>
          <span />
        </div>
        <ul className="space-y-1.5">
          {draft.items.map((row, index) => (
            <li key={row.id} className={cn("grid grid-cols-[1fr_3rem_6rem_2rem] items-center gap-1.5", showProblems && problemIds.has(row.id) && "rounded-sm ring-2 ring-red-300")}>
              <input
                aria-label={`Item ${index + 1} name`}
                value={row.name}
                maxLength={120}
                placeholder="Item name"
                onChange={(e) => updateItem(row.id, { name: e.target.value })}
                className="h-9 min-w-0 rounded-sm border border-gray-300 px-2 text-sm outline-none focus:ring-2 focus:ring-black/20"
              />
              <input
                aria-label={`Item ${index + 1} quantity`}
                inputMode="decimal"
                value={row.quantity}
                onChange={(e) => updateItem(row.id, { quantity: e.target.value })}
                className={cn(
                  "h-9 rounded-sm border px-1 text-center text-sm tabular-nums outline-none focus:ring-2 focus:ring-black/20",
                  parseQuantity(row.quantity) === null ? "border-red-400" : "border-gray-300"
                )}
              />
              <MoneyInput label={`Item ${index + 1} price`} cents={row.cents} onChange={(cents) => updateItem(row.id, { cents })} />
              <button
                type="button"
                aria-label={`Remove ${row.name || `item ${index + 1}`}`}
                onClick={() => setDraft((d) => ({ ...d, items: d.items.filter((i) => i.id !== row.id) }))}
                className="flex h-9 w-8 items-center justify-center text-gray-400 hover:text-red-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
        <Button
          variant="ghost"
          size="sm"
          className="mt-2"
          onClick={() => setDraft((d) => ({ ...d, items: [...d.items, { id: generateId(), name: "", quantity: "1", cents: null, isNew: true }] }))}
        >
          <Plus className="h-4 w-4" /> Add item
        </Button>
      </section>

      <section aria-label="Edit charges and discounts" className="border-t border-dashed border-gray-300 pt-3">
        <div className="text-[11px] uppercase tracking-wide text-gray-500">Tax, tip, fees & discounts</div>
        <p className="text-[11px] text-gray-400">Use a negative amount for a discount.</p>
        <ul className="mt-2 space-y-1.5">
          {draft.adjustments.map((row, index) => (
            <li key={row.id} className={cn("grid grid-cols-[1fr_6rem_2rem] items-center gap-1.5", showProblems && problemIds.has(row.id) && "rounded-sm ring-2 ring-red-300")}>
              <input
                aria-label={`Charge ${index + 1} name`}
                value={row.name}
                maxLength={120}
                placeholder="e.g. Tip"
                onChange={(e) => updateAdjustment(row.id, { name: e.target.value })}
                className="h-9 min-w-0 rounded-sm border border-gray-300 px-2 text-sm outline-none focus:ring-2 focus:ring-black/20"
              />
              <MoneyInput label={`Charge ${index + 1} amount`} cents={row.cents} onChange={(cents) => updateAdjustment(row.id, { cents })} />
              <button
                type="button"
                aria-label={`Remove ${row.name || `charge ${index + 1}`}`}
                onClick={() => setDraft((d) => ({ ...d, adjustments: d.adjustments.filter((a) => a.id !== row.id) }))}
                className="flex h-9 w-8 items-center justify-center text-gray-400 hover:text-red-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
        <Button
          variant="ghost"
          size="sm"
          className="mt-2"
          onClick={() => setDraft((d) => ({ ...d, adjustments: [...d.adjustments, { id: generateId(), name: "", cents: null, isNew: true }] }))}
        >
          <Plus className="h-4 w-4" /> Add tax, tip or discount
        </Button>
      </section>

      <section className="border-t border-dashed border-gray-300 pt-3 text-sm">
        <div className="flex justify-between font-bold">
          <span>New total</span>
          <span className="tabular-nums">{formatCurrency(total)}</span>
        </div>
        {mismatch && (
          <p className="mt-1 text-xs text-amber-700">
            The receipt says {formatCurrency(printed)} ({total > printed ? "+" : "−"}
            {formatCurrency(Math.abs(total - printed))}). Check for a missed or doubled line.
          </p>
        )}
        {removedWithClaims.length > 0 && (
          <p className="mt-2 text-xs text-amber-700">
            Removing {removedWithClaims.map((l) => l.name || "an untitled line").join(", ")} also removes what people claimed on {removedWithClaims.length === 1 ? "it" : "them"}.
          </p>
        )}
        {showProblems && problems.length > 0 && (
          <p role="alert" className="mt-2 text-xs text-red-600">
            {problems[0].message}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-2 text-xs text-red-600">
            {error}
          </p>
        )}
      </section>

      <div className="flex gap-2">
        <Button variant="ghost" className="flex-1" onClick={() => (setDraft(draftFromReceipt(receipt)), setShowProblems(false), onDone())}>
          Cancel
        </Button>
        <Button className="flex-1" onClick={save} disabled={ops.length === 0 && problems.length === 0}>
          Save changes
        </Button>
      </div>
    </div>
  )
}
