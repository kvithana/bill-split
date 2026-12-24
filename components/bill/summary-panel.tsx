"use client"

import { useState } from "react"
import type { Receipt } from "@/lib/types"
import type { SplitResult } from "@/lib/split/engine"
import type { Settlement, SettlementEntry } from "@/lib/split/settlement"
import type { Op, Role } from "@/lib/split/ops"
import type { DispatchResult } from "@/lib/client/bill-sync"
import { useMoney } from "./money"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { Hand, Line, PersonTag, Stamp } from "./primitives"
import { BillTotal } from "./item-list"

/** A few quiet words beside a name, only when there's something to say. */
function Status({ entry }: { entry: SettlementEntry }) {
  const money = useMoney()
  switch (entry.status) {
    case "payer":
      return <span className="text-[13px] text-subtle">paid the bill</span>
    case "paid":
      return <Hand>paid</Hand>
    case "partly-paid":
      return <span className="text-[13px] text-danger-text">{money.owed(entry.outstandingInCents)} to go</span>
    case "overpaid":
      return <span className="text-[13px] text-brand-text">owed {money.owed(-entry.outstandingInCents)} back</span>
    default:
      return null
  }
}

/**
 * Who owes what, as the bottom of a receipt: who paid, one line per person, and what's
 * still to come back. Tap a person for their lines and to mark them paid.
 */
export function SummaryPanel({
  receipt,
  split,
  settlement,
  role,
  meId,
  dispatch,
  onShowUnclaimed,
  onCopySummary,
  onFinalise,
}: {
  receipt: Receipt
  split: SplitResult
  settlement: Settlement
  role: Role
  meId: string | null
  dispatch: (...ops: Op[]) => DispatchResult
  onShowUnclaimed: () => void
  onCopySummary: () => void
  onFinalise: () => void
}) {
  const money = useMoney()
  const [expanded, setExpanded] = useState<string | null>(null)
  const isOwner = role === "owner"
  const locked = Boolean(receipt.isSettled)
  const payer = receipt.people.find((p) => p.id === settlement.payerId)
  const owing = settlement.entries.some((e) => e.status !== "payer" && e.shareInCents !== 0)

  if (receipt.people.length === 0) {
    return <p className="px-5 py-12 text-center text-[15px] text-subtle">Add people to see who owes what.</p>
  }

  return (
    <div className="px-5 pb-8 pt-5">
      {split.unallocated.totalInCents !== 0 && (
        <button type="button" onClick={onShowUnclaimed} className="mb-5 w-full text-left text-[15px] text-subtle">
          <span className="font-semibold text-ink tabular-nums">{money.bill(split.unallocated.totalInCents)}</span>
          {" isn't claimed yet, so totals may go up. "}
          <span className="underline underline-offset-4">See items</span>
        </button>
      )}

      {/* Who paid */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="caps mr-1 text-[13px] text-subtle">Paid by</span>
        {isOwner ? (
          <span role="radiogroup" aria-label="Who paid the bill" className="contents">
            {receipt.people.map((p) => {
              const selected = settlement.payerId === p.id
              return (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => dispatch({ type: "bill.setPayer", personId: selected ? null : p.id })}
                  className={cn("inline-flex min-h-11 items-center transition-opacity", payer && !selected && "opacity-30 hover:opacity-70")}
                >
                  <PersonTag people={receipt.people} personId={p.id} />
                </button>
              )
            })}
          </span>
        ) : payer ? (
          <PersonTag people={receipt.people} personId={payer.id} />
        ) : (
          <span className="text-[15px] text-subtle">not set yet</span>
        )}
      </div>
      {isOwner && !payer && <p className="text-[13px] text-subtle">Pick who paid to track who&apos;s paid them back.</p>}

      {/* Everyone's share */}
      <ul className="mt-4" aria-label="What everyone owes">
        {settlement.entries.map((entry) => {
          const person = split.people.find((p) => p.personId === entry.personId)!
          const isOpen = expanded === entry.personId
          const isMe = entry.personId === meId
          // Paying back only means something once we know who to pay; a payment can always be undone.
          const canMark = entry.status !== "payer" && (entry.shareInCents !== 0 || entry.paidInCents !== 0) && (Boolean(payer) || entry.paidInCents !== 0)
          const isPaid = entry.status === "paid" || entry.status === "partly-paid" || entry.status === "overpaid"
          const zero = entry.shareInCents === 0
          return (
            <li key={entry.personId}>
              <button
                type="button"
                onClick={() => setExpanded(isOpen ? null : entry.personId)}
                aria-expanded={isOpen}
                aria-label={`${entry.name}'s breakdown`}
                className="flex min-h-[52px] w-full items-center gap-2 text-left"
              >
                <PersonTag people={receipt.people} personId={entry.personId} />
                {isMe && <Hand className="text-[19px]">(you)</Hand>}
                <Status entry={entry} />
                <span className="leader" aria-hidden />
                <span className={cn("text-right text-[17px] font-semibold tabular-nums", (zero || entry.status === "paid" || entry.status === "payer") && "font-normal text-subtle", entry.status === "paid" && "line-through")}>
                  {money.share(entry.personId, entry.shareInCents)}
                  {money.home && !zero && <span className="block text-[13px] font-normal text-subtle">{money.bill(entry.shareInCents)}</span>}
                </span>
              </button>

              {isOpen && (
                <div className="mb-3 animate-in fade-in-0 slide-in-from-top-1 space-y-1 pb-1 pl-3 text-[15px] duration-150">
                  {person.lines.length === 0 && <p className="text-[13px] text-subtle">Nothing claimed yet.</p>}
                  {person.lines.map((line) => (
                    <Line
                      key={line.id}
                      label={<span className="text-subtle">{line.name}</span>}
                      value={<span className="text-subtle">{money.bill(line.amountInCents)}</span>}
                    />
                  ))}
                  {isPaid && entry.paidAt && (
                    <p className="text-[13px] text-subtle">
                      Paid {money.owed(entry.paidInCents)} on {new Date(entry.paidAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                    </p>
                  )}
                  {canMark && (
                    <div className="-ml-3 flex flex-wrap gap-1">
                      {isPaid ? (
                        <>
                          {entry.status !== "paid" && (
                            <Button size="sm" variant="ghost" className="text-brand-text" onClick={() => dispatch({ type: "payment.mark", personId: entry.personId, paid: true })}>
                              Update to {money.share(entry.personId, entry.shareInCents)}
                            </Button>
                          )}
                          <Button size="sm" variant="ghost" className="text-subtle" onClick={() => dispatch({ type: "payment.mark", personId: entry.personId, paid: false })}>
                            Undo paid
                          </Button>
                        </>
                      ) : (
                        <Button size="sm" variant="ghost" className="text-brand-text" onClick={() => dispatch({ type: "payment.mark", personId: entry.personId, paid: true })}>
                          {isMe ? "I've paid" : `Mark ${entry.name} as paid`}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>

      <BillTotal totalInCents={split.totalInCents} homeFirst className="mt-3" />

      {/* What's come back so far */}
      {payer && owing && (
        <>
          <div className="pt-3 text-[15px]">
            {settlement.isSettled ? (
              <div className="flex justify-center py-2">
                <Stamp rotate={-4} className="text-lg">
                  All square
                </Stamp>
              </div>
            ) : (
              <>
                {settlement.collectedInCents !== 0 && (
                  <Line label={<span className="caps text-[13px] text-subtle">Paid back</span>} value={money.owed(settlement.collectedInCents)} />
                )}
                <Line label={<span className="caps text-[13px] font-semibold">Still to come</span>} value={<span className="font-semibold">{money.owed(settlement.outstandingInCents)}</span>} />
              </>
            )}
          </div>
        </>
      )}

      <div className="mt-8 space-y-1">
        <Button variant="outline" className="w-full" onClick={onCopySummary}>
          Copy summary for the group chat
        </Button>
        {isOwner && (
          <Button variant="ghost" className="w-full text-subtle" onClick={locked ? () => dispatch({ type: "bill.lock", locked: false }) : onFinalise}>
            {locked ? "Reopen splits" : "Finalise splits"}
          </Button>
        )}
        {!isOwner && locked && <p className="pt-2 text-center text-[13px] text-subtle">Splits are final. You can still mark payments.</p>}
      </div>
    </div>
  )
}
