"use client"

import type { Person, Receipt, ReceiptAdjustment, ReceiptLineItem } from "@/lib/types"
import type { Allocation, SplitResult } from "@/lib/split/engine"
import { useMoney } from "./money"
import { cn } from "@/lib/utils"
import { Hand, Line, PenTick, PersonTag, Rule } from "./primitives"

const ADJUSTMENT_METHOD_LABEL: Record<string, string> = {
  proportional: "Split by spend",
  equal: "Split evenly",
  shares: "Split between chosen people",
  exact: "Exact amounts",
}

/** Who has a share of this line, as coloured name tags. */
function Claimants({ people, allocation, item }: { people: Person[]; allocation: Allocation; item?: ReceiptLineItem }) {
  const ids = Object.keys(allocation.byPerson)
  if (ids.length === 0) return null
  const showUnits = (item?.splitting?.method ?? "units") === "units"
  const units = new Map(item?.splitting?.portions.map((p) => [p.personId, p.portions]) ?? [])
  return (
    <>
      {ids.map((id) => (
        <PersonTag key={id} people={people} personId={id} className="animate-ink-in">
          {showUnits && (units.get(id) ?? 0) > 1 && <span className="ml-1">×{units.get(id)}</span>}
        </PersonTag>
      ))}
    </>
  )
}

function Status({ allocation }: { allocation: Allocation }) {
  const money = useMoney()
  if (allocation.overAllocated) return <span className="shrink-0 font-semibold text-danger-text">Amounts don&apos;t add up</span>
  if (allocation.status !== "partial") return null
  if (allocation.units) {
    const left = Math.max(0, allocation.units.quantity - allocation.units.claimed)
    return <span className="shrink-0">{left} of {allocation.units.quantity} left</span>
  }
  return <span className="shrink-0">{money.bill(allocation.unallocatedInCents)} left</span>
}

function Meta({ people, allocation, item }: { people: Person[]; allocation: Allocation; item?: ReceiptLineItem }) {
  const status = <Status allocation={allocation} />
  return (
    <span className="mt-1.5 flex min-w-0 flex-wrap items-center gap-1.5 text-[13px] text-subtle">
      <Claimants people={people} allocation={allocation} item={item} />
      {status}
    </span>
  )
}

function Amounts({ total, mine }: { total: number; mine: number }) {
  const money = useMoney()
  return (
    <span className="shrink-0 text-right">
      <span className="block text-[15px] tabular-nums">{money.bill(total)}</span>
      {mine !== 0 && (
        <Hand className="mt-1 block text-[19px]">
          you {money.bill(mine)}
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

  return (
    <li className="flex items-stretch">
      {/* The box: "I had this", one tap. */}
      {canQuickClaim && (
        <button
          type="button"
          onClick={() => onToggleMine(item, mine > 0 ? 0 : 1)}
          aria-label={mine > 0 ? `Unclaim ${item.name}` : `Claim ${item.name}`}
          aria-pressed={mine > 0}
          className="group flex w-14 shrink-0 items-start justify-center pl-2 pt-[14px] transition-colors active:bg-ink/[0.04]"
        >
          <span aria-hidden className="relative h-5 w-5 border-2 border-ink transition-transform duration-150 group-active:scale-90">
            {mine > 0 && <PenTick className="absolute -left-1 -top-2.5 h-7 w-7 text-brand-text" />}
          </span>
        </button>
      )}
      {/* The rest of the line: who had it. */}
      <button
        type="button"
        onClick={() => onOpen(item.id)}
        aria-label={`Split options for ${item.name}`}
        className={cn(
          "flex min-h-[60px] min-w-0 flex-1 items-start gap-3 py-3 pr-5 text-left transition-colors active:bg-ink/[0.04]",
          canQuickClaim ? "pl-1" : "pl-5"
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold uppercase leading-snug">
            {item.quantity !== 1 && <span className="font-normal text-subtle">{item.quantity} × </span>}
            {item.name || "Untitled item"}
          </span>
          <Meta people={people} allocation={allocation} item={item} />
        </span>
        <Amounts total={item.totalPriceInCents} mine={myAmount} />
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
        className="flex min-h-[56px] w-full min-w-0 items-start gap-3 py-2.5 pl-5 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] uppercase leading-snug">{adjustment.name || "Untitled charge"}</span>
          <span className="mt-0.5 block truncate text-[13px] text-subtle">{ADJUSTMENT_METHOD_LABEL[adjustment.splitting.method]}</span>
        </span>
        <span className="pr-5">
          <Amounts total={adjustment.amountInCents} mine={myAmount} />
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
  const money = useMoney()
  const locked = Boolean(receipt.isSettled)
  const byId = new Map(split.allocations.map((a) => [a.id, a]))
  const toClaim = split.allocations.filter((a) => a.kind === "item" && (a.status === "unclaimed" || a.status === "partial")).length
  const nothingMine = Boolean(meId) && !split.allocations.some((a) => a.kind === "item" && (a.byPerson[meId!] ?? 0) !== 0)

  return (
    <section aria-label="Bill">
      <div className="px-5 pt-4">
        <p className="text-[13px] text-subtle">{toClaim === 0 ? "All claimed" : `${toClaim} to claim`}</p>
        {nothingMine && !locked && (
          <p className="mt-1 text-[13px] text-subtle">Tick what you had. Tap an item to split it with others.</p>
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

      {receipt.adjustments.length > 0 && (
        <>
          <Rule className="mx-5 mt-2" />
          <Line className="px-5 pb-1 pt-3 text-[15px]" label={<span className="caps text-[13px] text-subtle">Subtotal</span>} value={money.bill(split.itemsTotalInCents)} />
          <ul aria-label="Charges and discounts">
            {receipt.adjustments.map((adj) => (
              <AdjustmentRow key={adj.id} adjustment={adj} allocation={byId.get(adj.id)!} meId={meId} onOpen={onOpen} />
            ))}
          </ul>
        </>
      )}

      <BillTotal totalInCents={split.totalInCents} className="px-5 pb-5 pt-2" />
    </section>
  )
}

/**
 * The bill's total between double rules, as printed at the foot of a receipt. When shares
 * are converted, `homeFirst` leads with what it cost you (as the shares above it do) and
 * gives the receipt's figure underneath; otherwise the receipt's figure leads.
 */
export function BillTotal({ totalInCents, homeFirst = false, className }: { totalInCents: number; homeFirst?: boolean; className?: string }) {
  const money = useMoney()
  const lead = homeFirst && money.home ? money.owed(totalInCents) : money.bill(totalInCents)
  return (
    <div className={className}>
      <Rule double />
      <div className="flex items-baseline justify-between py-3">
        <span className="text-xl font-bold uppercase tracking-[0.06em]">Total</span>
        <span className="text-2xl font-bold tabular-nums">{lead}</span>
      </div>
      {money.home && (
        <Line
          className="-mt-2 pb-3 text-[15px] text-subtle"
          label={<span className="caps text-[13px]">{homeFirst ? "On the receipt" : `Charged in ${money.home.currency}`}</span>}
          value={homeFirst ? money.bill(totalInCents) : money.owed(totalInCents)}
        />
      )}
      <Rule double />
    </div>
  )
}
