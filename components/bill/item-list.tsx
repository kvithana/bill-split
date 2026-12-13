"use client"

import { Check, SlidersHorizontal } from "lucide-react"
import type { Person, Receipt, ReceiptAdjustment, ReceiptLineItem } from "@/lib/types"
import type { Allocation, SplitResult } from "@/lib/split/engine"
import { formatCurrency } from "@/lib/money"
import { cn } from "@/lib/utils"
import { colorFor, SectionTitle } from "./primitives"

const ADJUSTMENT_METHOD_LABEL: Record<string, string> = {
  proportional: "Split by spend",
  equal: "Split evenly",
  shares: "Split between chosen people",
  exact: "Exact amounts",
}

/** "● Alice, ● Bob ×2" — who has a share of this line, colour-keyed to their avatar. */
function Claimants({ people, allocation, item }: { people: Person[]; allocation: Allocation; item?: ReceiptLineItem }) {
  const ids = Object.keys(allocation.byPerson)
  if (ids.length === 0) return null
  const showUnits = (item?.splitting?.method ?? "units") === "units"
  const units = new Map(item?.splitting?.portions.map((p) => [p.personId, p.portions]) ?? [])
  const visible = ids.length > 3 ? ids.slice(0, 2) : ids
  return (
    <span className="min-w-0 truncate">
      {visible.map((id, i) => (
        <span key={id}>
          {i > 0 && ", "}
          <span aria-hidden className="mr-1 inline-block h-2 w-2 rounded-full align-middle" style={{ backgroundColor: colorFor(people, id) }} />
          {people.find((p) => p.id === id)?.name ?? "Someone"}
          {showUnits && (units.get(id) ?? 0) > 1 && ` ×${units.get(id)}`}
        </span>
      ))}
      {ids.length > visible.length && ` +${ids.length - visible.length} more`}
    </span>
  )
}

function Status({ allocation }: { allocation: Allocation }) {
  if (allocation.overAllocated) return <span className="shrink-0 font-medium text-danger-text">Amounts don&apos;t add up</span>
  if (allocation.status === "unclaimed") return <span className="shrink-0">Not claimed yet</span>
  if (allocation.status !== "partial") return null
  if (allocation.units) {
    const left = Math.max(0, allocation.units.quantity - allocation.units.claimed)
    return <span className="shrink-0 font-medium text-brand-text">{left} of {allocation.units.quantity} left</span>
  }
  return <span className="shrink-0 font-medium text-brand-text">{formatCurrency(allocation.unallocatedInCents)} left</span>
}

function Meta({ people, allocation, item }: { people: Person[]; allocation: Allocation; item?: ReceiptLineItem }) {
  const hasClaimants = Object.keys(allocation.byPerson).length > 0
  const status = <Status allocation={allocation} />
  return (
    <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-sm text-subtle">
      <Claimants people={people} allocation={allocation} item={item} />
      {hasClaimants && (allocation.status === "partial" || allocation.overAllocated) && <span aria-hidden>·</span>}
      {status}
    </span>
  )
}

function Amounts({ total, mine }: { total: number; mine: number }) {
  return (
    <span className="shrink-0 text-right">
      <span className="block text-base tabular-nums">{formatCurrency(total)}</span>
      {mine !== 0 && <span className="block text-sm font-medium text-brand-text tabular-nums">You {formatCurrency(mine)}</span>}
    </span>
  )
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
  const isMine = mine > 0 || myAmount !== 0

  const mainAction = () => (canQuickClaim ? onToggleMine(item, mine > 0 ? 0 : 1) : onOpen(item.id))
  const mainLabel = canQuickClaim ? (mine > 0 ? `Unclaim ${item.name}` : `Claim ${item.name}`) : `Split ${item.name}`

  return (
    <li className={cn("flex items-stretch transition-colors", isMine && "bg-zone")}>
      <button
        type="button"
        onClick={mainAction}
        aria-label={mainLabel}
        aria-pressed={canQuickClaim ? mine > 0 : undefined}
        className="flex min-h-[68px] min-w-0 flex-1 items-center gap-3 py-3 pl-4 pr-1 text-left active:bg-ink/5"
      >
        {canQuickClaim && (
          <span
            aria-hidden
            className={cn(
              "flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors",
              mine > 0 ? "bg-brand text-white" : "border-2 border-line bg-page"
            )}
          >
            {mine > 0 && <Check className="h-4 w-4" strokeWidth={3} />}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-base font-medium leading-snug">
            {item.quantity !== 1 && <span className="font-normal text-subtle">{item.quantity} × </span>}
            {item.name || "Untitled item"}
          </span>
          <Meta people={people} allocation={allocation} item={item} />
        </span>
        <Amounts total={item.totalPriceInCents} mine={myAmount} />
      </button>
      <button
        type="button"
        onClick={() => onOpen(item.id)}
        aria-label={`Split options for ${item.name}`}
        className="flex w-12 shrink-0 items-center justify-center text-subtle transition-colors hover:text-ink"
      >
        <SlidersHorizontal className="h-[18px] w-[18px]" />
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
      <button
        type="button"
        onClick={() => onOpen(adjustment.id)}
        aria-label={`Split options for ${adjustment.name}`}
        className="flex min-h-[64px] w-full min-w-0 items-center gap-3 py-3 pl-4 text-left active:bg-ink/5"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-base leading-snug">{adjustment.name || "Untitled charge"}</span>
          <span className="mt-0.5 block truncate text-sm text-subtle">{ADJUSTMENT_METHOD_LABEL[adjustment.splitting.method]}</span>
        </span>
        <Amounts total={adjustment.amountInCents} mine={myAmount} />
        <span className="flex w-12 shrink-0 items-center justify-center text-subtle">
          <SlidersHorizontal className="h-[18px] w-[18px]" />
        </span>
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
  const toClaim = split.allocations.filter((a) => a.kind === "item" && (a.status === "unclaimed" || a.status === "partial")).length
  const nothingMine = Boolean(meId) && !split.allocations.some((a) => a.kind === "item" && (a.byPerson[meId!] ?? 0) !== 0)

  return (
    <section aria-label="Bill">
      <div className="px-4 pb-2 pt-5">
        <SectionTitle aside={toClaim === 0 ? "All claimed" : `${toClaim} to claim`}>Items</SectionTitle>
        {nothingMine && !locked && <p className="mt-1 text-[15px] text-subtle">Tap each thing you had. Shared something? Use the sliders.</p>}
      </div>

      {receipt.lineItems.length === 0 ? (
        <p className="px-4 py-8 text-center text-[15px] text-subtle">No items yet.</p>
      ) : (
        <ul className="divide-y divide-line border-y border-line" aria-label="Items">
          {receipt.lineItems.map((item) => (
            <ItemRow key={item.id} item={item} allocation={byId.get(item.id)!} people={receipt.people} meId={meId} locked={locked} onToggleMine={onToggleMine} onOpen={onOpen} />
          ))}
        </ul>
      )}

      {receipt.adjustments.length > 0 && (
        <>
          <div className="flex items-baseline justify-between px-4 pb-1 pt-4 text-[15px] text-subtle">
            <span>Subtotal</span>
            <span className="tabular-nums">{formatCurrency(split.itemsTotalInCents)}</span>
          </div>
          <ul className="divide-y divide-line" aria-label="Charges and discounts">
            {receipt.adjustments.map((adj) => (
              <AdjustmentRow key={adj.id} adjustment={adj} allocation={byId.get(adj.id)!} meId={meId} onOpen={onOpen} />
            ))}
          </ul>
        </>
      )}

      <div className="flex items-baseline justify-between border-t border-line px-4 py-4">
        <span className="font-display text-lg font-semibold">Total</span>
        <span className="font-display text-xl font-semibold tabular-nums">{formatCurrency(split.totalInCents)}</span>
      </div>
    </section>
  )
}
