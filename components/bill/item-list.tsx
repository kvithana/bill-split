"use client"

import { Check, ChevronRight } from "lucide-react"
import type { Person, Receipt, ReceiptAdjustment, ReceiptLineItem } from "@/lib/types"
import type { Allocation, SplitResult } from "@/lib/split/engine"
import { formatCurrency } from "@/lib/money"
import { cn } from "@/lib/utils"
import { PersonAvatar } from "./primitives"

const ADJUSTMENT_METHOD_LABEL: Record<string, string> = {
  proportional: "by spend",
  equal: "split evenly",
  shares: "chosen people",
  exact: "exact amounts",
}

function Claimants({ people, allocation, item }: { people: Person[]; allocation: Allocation; item?: ReceiptLineItem }) {
  const ids = Object.keys(allocation.byPerson)
  if (ids.length === 0) return null
  const units = new Map(item?.splitting?.portions.map((p) => [p.personId, p.portions]) ?? [])
  const visible = ids.slice(0, 4)
  return (
    <span className="flex items-center -space-x-1.5" aria-label={`Claimed by ${ids.map((id) => people.find((p) => p.id === id)?.name).join(", ")}`}>
      {visible.map((id) => (
        <span key={id} className="relative">
          <PersonAvatar people={people} personId={id} size="sm" />
          {(units.get(id) ?? 0) > 1 && (
            <span className="absolute -bottom-1 -right-1 rounded-full bg-black px-1 text-[8px] font-bold leading-3 text-white">
              {units.get(id)}
            </span>
          )}
        </span>
      ))}
      {ids.length > visible.length && (
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-gray-200 text-[9px] font-bold text-gray-600 ring-2 ring-white">
          +{ids.length - visible.length}
        </span>
      )}
    </span>
  )
}

function statusText(allocation: Allocation, canQuickClaim: boolean): { text: string; tone: "muted" | "warn" } | null {
  if (allocation.status === "empty") return null
  if (allocation.status === "unclaimed") return { text: canQuickClaim ? "Tap if you had this" : "Not claimed yet", tone: "warn" }
  if (allocation.status === "partial") {
    if (allocation.units) {
      const left = Math.max(0, allocation.units.quantity - allocation.units.claimed)
      return { text: `${left} of ${allocation.units.quantity} unclaimed`, tone: "warn" }
    }
    return { text: `${formatCurrency(allocation.unallocatedInCents)} unclaimed`, tone: "warn" }
  }
  if (allocation.overAllocated) return { text: "Amounts no longer fit — check split", tone: "warn" }
  return null
}

export function ItemRow({
  item,
  allocation,
  people,
  meId,
  locked,
  onToggleMine,
  onOpen,
}: {
  item: ReceiptLineItem
  allocation: Allocation
  people: Person[]
  meId: string | null
  locked: boolean
  onToggleMine: (item: ReceiptLineItem, portions: number) => void
  onOpen: (id: string) => void
}) {
  const method = item.splitting?.method ?? "units"
  const mine = meId ? (item.splitting?.portions.find((p) => p.personId === meId)?.portions ?? 0) : 0
  const myAmount = meId ? (allocation.byPerson[meId] ?? 0) : 0
  const canQuickClaim = Boolean(meId) && !locked && method !== "exact"
  const status = statusText(allocation, canQuickClaim)

  const mainAction = () => (canQuickClaim ? onToggleMine(item, mine > 0 ? 0 : 1) : onOpen(item.id))
  const mainLabel = canQuickClaim
    ? mine > 0
      ? `Unclaim ${item.name}`
      : `Claim ${item.name}`
    : `Split ${item.name}`

  return (
    <li
      className={cn(
        "flex items-stretch border-l-2 transition-colors",
        mine > 0 || myAmount !== 0 ? "border-l-green-600 bg-green-50/70" : allocation.status === "unclaimed" ? "border-l-amber-400" : allocation.status === "partial" ? "border-l-amber-300 bg-amber-50/40" : "border-l-transparent"
      )}
    >
      <button type="button" onClick={mainAction} aria-label={mainLabel} aria-pressed={canQuickClaim ? mine > 0 : undefined} className="flex min-w-0 flex-1 items-start gap-2 px-3 py-2.5 text-left active:bg-black/5">
        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
          {mine > 0 ? (
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-green-600 text-white">
              <Check className="h-3.5 w-3.5" />
            </span>
          ) : canQuickClaim ? (
            <span className="h-5 w-5 rounded-full border-2 border-dashed border-gray-300" />
          ) : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold leading-snug">
            {item.quantity !== 1 && <span className="mr-1 text-xs font-normal text-gray-500">{item.quantity}×</span>}
            {item.name || "Untitled item"}
          </span>
          <span className="mt-1 flex min-h-5 flex-wrap items-center gap-2">
            <Claimants people={people} allocation={allocation} item={item} />
            {status && <span className={cn("text-[11px]", status.tone === "warn" ? "text-amber-700" : "text-gray-500")}>{status.text}</span>}
            {method === "exact" && allocation.status === "complete" && <span className="text-[11px] text-gray-500">exact amounts</span>}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block font-mono text-sm tabular-nums">{formatCurrency(item.totalPriceInCents)}</span>
          {myAmount !== 0 && <span className="block font-mono text-[11px] text-green-700 tabular-nums">you {formatCurrency(myAmount)}</span>}
        </span>
      </button>
      <button type="button" onClick={() => onOpen(item.id)} aria-label={`Split options for ${item.name}`} className="flex w-10 shrink-0 items-center justify-center border-l border-dashed border-gray-200 text-gray-400 hover:text-gray-800">
        <ChevronRight className="h-4 w-4" />
      </button>
    </li>
  )
}

export function AdjustmentRow({
  adjustment,
  allocation,
  meId,
  onOpen,
}: {
  adjustment: ReceiptAdjustment
  allocation: Allocation
  meId: string | null
  onOpen: (id: string) => void
}) {
  const myAmount = meId ? (allocation.byPerson[meId] ?? 0) : 0
  return (
    <li>
      <button type="button" onClick={() => onOpen(adjustment.id)} aria-label={`Split options for ${adjustment.name}`} className="flex w-full items-start gap-2 px-3 py-2 pl-10 text-left active:bg-black/5">
        <span className="min-w-0 flex-1">
          <span className="block text-sm">{adjustment.name || "Untitled charge"}</span>
          <span className="text-[11px] text-gray-500">{ADJUSTMENT_METHOD_LABEL[adjustment.splitting.method]}</span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block font-mono text-sm tabular-nums">{formatCurrency(adjustment.amountInCents)}</span>
          {myAmount !== 0 && <span className="block font-mono text-[11px] text-green-700 tabular-nums">you {formatCurrency(myAmount)}</span>}
        </span>
        <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-gray-400" />
      </button>
    </li>
  )
}

export function ItemList({
  receipt,
  split,
  meId,
  onToggleMine,
  onOpen,
}: {
  receipt: Receipt
  split: SplitResult
  meId: string | null
  onToggleMine: (item: ReceiptLineItem, portions: number) => void
  onOpen: (id: string) => void
}) {
  const locked = Boolean(receipt.isSettled)
  const byId = new Map(split.allocations.map((a) => [a.id, a]))
  const unclaimedCount = split.allocations.filter((a) => a.kind === "item" && (a.status === "unclaimed" || a.status === "partial")).length

  return (
    <div>
      <div className="flex items-baseline justify-between px-3 pb-1 pt-3 text-[11px] uppercase tracking-wide text-gray-500">
        <span>Items</span>
        <span>{unclaimedCount === 0 ? "all claimed" : `${unclaimedCount} to claim`}</span>
      </div>
      {receipt.lineItems.length === 0 ? (
        <p className="px-3 py-6 text-center text-sm text-gray-500">No items yet.</p>
      ) : (
        <ul className="divide-y divide-dashed divide-gray-200" aria-label="Items">
          {receipt.lineItems.map((item) => (
            <ItemRow key={item.id} item={item} allocation={byId.get(item.id)!} people={receipt.people} meId={meId} locked={locked} onToggleMine={onToggleMine} onOpen={onOpen} />
          ))}
        </ul>
      )}

      {receipt.adjustments.length > 0 && (
        <>
          <div className="mt-2 flex items-baseline justify-between border-t border-dashed border-gray-300 px-3 pb-1 pt-3 text-[11px] uppercase tracking-wide text-gray-500">
            <span>Subtotal</span>
            <span className="font-mono normal-case tabular-nums">{formatCurrency(split.itemsTotalInCents)}</span>
          </div>
          <ul aria-label="Charges and discounts">
            {receipt.adjustments.map((adj) => (
              <AdjustmentRow key={adj.id} adjustment={adj} allocation={byId.get(adj.id)!} meId={meId} onOpen={onOpen} />
            ))}
          </ul>
        </>
      )}

      <div className="mt-2 flex items-baseline justify-between border-t border-dashed border-gray-300 px-3 py-3">
        <span className="font-bold uppercase">Total</span>
        <span className="font-mono text-lg font-bold tabular-nums">{formatCurrency(split.totalInCents)}</span>
      </div>
    </div>
  )
}
