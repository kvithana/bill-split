"use client"

import { Check, SlidersHorizontal } from "lucide-react"
import type { Person, Receipt, ReceiptAdjustment, ReceiptLineItem } from "@/lib/types"
import type { Allocation, SplitResult } from "@/lib/split/engine"
import { formatCurrency } from "@/lib/money"
import { cn } from "@/lib/utils"
import { colorFor, Hand, Line, PenTick, Rule, SectionTitle } from "./primitives"

const ADJUSTMENT_METHOD_LABEL: Record<string, string> = {
  proportional: "Split by spend",
  equal: "Split evenly",
  shares: "Split between chosen people",
  exact: "Exact amounts",
}

/** Who has a share of this line, each written in their own pen. */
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
          {i > 0 && <span className="text-subtle">, </span>}
          <Hand color={colorFor(people, id)} className="text-[20px]">
            {people.find((p) => p.id === id)?.name ?? "Someone"}
            {showUnits && (units.get(id) ?? 0) > 1 && ` ×${units.get(id)}`}
          </Hand>
        </span>
      ))}
      {ids.length > visible.length && <span className="text-[13px] text-subtle"> +{ids.length - visible.length} more</span>}
    </span>
  )
}

function Status({ allocation }: { allocation: Allocation }) {
  if (allocation.overAllocated) return <span className="shrink-0 font-semibold text-danger-text">Amounts don&apos;t add up</span>
  if (allocation.status === "unclaimed") return <span className="shrink-0">Not claimed yet</span>
  if (allocation.status !== "partial") return null
  if (allocation.units) {
    const left = Math.max(0, allocation.units.quantity - allocation.units.claimed)
    return <span className="shrink-0 font-semibold text-ink">{left} of {allocation.units.quantity} left</span>
  }
  return <span className="shrink-0 font-semibold text-ink">{formatCurrency(allocation.unallocatedInCents)} left</span>
}

function Meta({ people, allocation, item }: { people: Person[]; allocation: Allocation; item?: ReceiptLineItem }) {
  const hasClaimants = Object.keys(allocation.byPerson).length > 0
  const status = <Status allocation={allocation} />
  return (
    <span className="mt-1 flex min-h-[22px] min-w-0 items-center gap-1.5 text-[13px] text-subtle">
      <Claimants people={people} allocation={allocation} item={item} />
      {hasClaimants && (allocation.status === "partial" || allocation.overAllocated) && <span aria-hidden>·</span>}
      {status}
    </span>
  )
}

function Amounts({ total, mine }: { total: number; mine: number }) {
  return (
    <span className="shrink-0 text-right">
      <span className="block text-[15px] font-medium tabular-nums">{formatCurrency(total)}</span>
      {mine !== 0 && (
        <Hand className="mt-1 block text-[20px]">
          You {formatCurrency(mine)}
        </Hand>
      )}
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
    <li className="flex items-stretch">
      <button
        type="button"
        onClick={mainAction}
        aria-label={mainLabel}
        aria-pressed={canQuickClaim ? mine > 0 : undefined}
        className="flex min-h-[64px] min-w-0 flex-1 items-start gap-3 py-3 pl-5 pr-1 text-left transition-colors active:bg-ink/[0.04]"
      >
        {canQuickClaim && (
          <span aria-hidden className="relative mt-0.5 h-[22px] w-[22px] shrink-0 border-2 border-ink">
            {mine > 0 && <PenTick className="absolute -left-1 -top-2.5 h-8 w-8 text-brand-text" />}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-medium uppercase leading-snug tracking-[0.02em]">
            {item.quantity !== 1 && <span className="font-normal text-subtle">{item.quantity} × </span>}
            <span className={cn(isMine && "highlighter")}>{item.name || "Untitled item"}</span>
          </span>
          <Meta people={people} allocation={allocation} item={item} />
        </span>
        <Amounts total={item.totalPriceInCents} mine={myAmount} />
      </button>
      <button
        type="button"
        onClick={() => onOpen(item.id)}
        aria-label={`Split options for ${item.name}`}
        className="flex w-12 shrink-0 items-start justify-center pr-2 pt-3 text-subtle transition-colors hover:text-ink"
      >
        <span className="flex h-[22px] items-center">
          <SlidersHorizontal className="h-[18px] w-[18px]" />
        </span>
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
        className="flex min-h-[56px] w-full min-w-0 items-start gap-3 py-2.5 pl-5 text-left active:bg-ink/[0.04]"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] uppercase leading-snug tracking-[0.02em]">{adjustment.name || "Untitled charge"}</span>
          <span className="mt-0.5 block truncate text-[13px] text-subtle">{ADJUSTMENT_METHOD_LABEL[adjustment.splitting.method]}</span>
        </span>
        <Amounts total={adjustment.amountInCents} mine={myAmount} />
        <span className="flex w-12 shrink-0 items-start justify-center pr-2 pt-0.5 text-subtle">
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
      <div className="px-5 pb-1 pt-4">
        <SectionTitle aside={toClaim === 0 ? "All claimed" : `${toClaim} to claim`}>Items</SectionTitle>
        {nothingMine && !locked && (
          <p className="mt-2">
            <Hand className="text-[21px]">Tick everything you had. Shared it? Use the sliders →</Hand>
          </p>
        )}
      </div>

      {receipt.lineItems.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-subtle">No items yet.</p>
      ) : (
        <ul aria-label="Items">
          {receipt.lineItems.map((item) => (
            <ItemRow key={item.id} item={item} allocation={byId.get(item.id)!} people={receipt.people} meId={meId} locked={locked} onToggleMine={onToggleMine} onOpen={onOpen} />
          ))}
        </ul>
      )}

      <Rule className="mx-5 mt-2" />

      {receipt.adjustments.length > 0 && (
        <>
          <Line className="px-5 pb-1 pt-3 text-[15px]" label={<span className="caps text-[13px] font-semibold">Subtotal</span>} value={formatCurrency(split.itemsTotalInCents)} />
          <ul aria-label="Charges and discounts">
            {receipt.adjustments.map((adj) => (
              <AdjustmentRow key={adj.id} adjustment={adj} allocation={byId.get(adj.id)!} meId={meId} onOpen={onOpen} />
            ))}
          </ul>
        </>
      )}

      <div className="px-5 pb-5 pt-2">
        <Rule double />
        <div className="flex items-baseline justify-between py-3">
          <span className="text-xl font-bold uppercase tracking-[0.06em]">Total</span>
          <span className="text-2xl font-bold tabular-nums">{formatCurrency(split.totalInCents)}</span>
        </div>
        <Rule double />
      </div>
    </section>
  )
}
