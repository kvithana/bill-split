"use client"

import { useState } from "react"
import { CheckCircle2, ChevronDown, ChevronRight, ClipboardCopy, Lock, LockOpen } from "lucide-react"
import type { Receipt } from "@/lib/types"
import type { SplitResult } from "@/lib/split/engine"
import type { Settlement, SettlementEntry } from "@/lib/split/settlement"
import type { Op, Role } from "@/lib/split/ops"
import type { DispatchResult } from "@/lib/client/bill-sync"
import { useMoney } from "./money"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { Hand, Line, PenTick, PersonTag, Pill, SectionTitle, Stamp } from "./primitives"

function StatusPill({ entry, payerName }: { entry: SettlementEntry; payerName?: string }) {
  const money = useMoney()
  switch (entry.status) {
    case "payer":
      return <Pill tone="solid">Paid the bill</Pill>
    case "paid":
      return <Stamp rotate={-5}>Paid back</Stamp>
    case "partly-paid":
      return <Pill tone="danger">Owes {money.owed(entry.outstandingInCents)} more</Pill>
    case "overpaid":
      return <Pill tone="brand">Owed {money.owed(-entry.outstandingInCents)} back</Pill>
    case "nothing-owed":
      return <Pill>Nothing to pay</Pill>
    case "owes":
      return payerName ? <Pill>Owes {payerName}</Pill> : null
  }
}

export function SummaryPanel({
  receipt,
  split,
  settlement,
  role,
  meId,
  dispatch,
  onOpenLine,
  onCopySummary,
  onFinalise,
}: {
  receipt: Receipt
  split: SplitResult
  settlement: Settlement
  role: Role
  meId: string | null
  dispatch: (...ops: Op[]) => DispatchResult
  onOpenLine: (id: string) => void
  onCopySummary: () => void
  onFinalise: () => void
}) {
  const money = useMoney()
  const [expanded, setExpanded] = useState<string | null>(meId)
  const isOwner = role === "owner"
  const locked = Boolean(receipt.isSettled)
  const payer = receipt.people.find((p) => p.id === settlement.payerId)

  return (
    <div className="space-y-7 px-5 pb-8 pt-5">
      {split.unallocated.totalInCents !== 0 && (
        <section aria-label="Still to claim">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="caps text-[13px] font-bold">Still to claim</h2>
            <span className="text-lg font-bold tabular-nums">{money.bill(split.unallocated.totalInCents)}</span>
          </div>
          <p className="mt-1 text-[13px] text-subtle">Totals below go up as these are claimed. Tap one to split it.</p>
          <ul className="mt-2">
            {split.unallocated.lines.map((line) => (
              <li key={line.id}>
                <button type="button" onClick={() => onOpenLine(line.id)} className="flex min-h-11 w-full items-center gap-2 py-1.5 text-left">
                  <span className="min-w-0 flex-1">
                    <Line label={<span className="text-[15px] uppercase">{line.name}</span>} value={<span className="text-[15px]">{money.bill(line.amountInCents)}</span>} />
                    {line.detail && <span className="block truncate text-[13px] text-subtle">{line.detail}</span>}
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-subtle" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="Who paid the bill">
        <SectionTitle>Who paid the bill?</SectionTitle>
        {isOwner ? (
          <>
            <div className="mt-1 flex flex-wrap gap-x-5" role="radiogroup" aria-label="Who paid the bill">
              {receipt.people.map((p) => {
                const selected = settlement.payerId === p.id
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => dispatch({ type: "bill.setPayer", personId: selected ? null : p.id })}
                    className={cn("relative inline-flex min-h-11 items-center gap-2 px-0.5 text-[15px]", selected ? "font-semibold" : "text-subtle hover:text-ink")}
                  >
                    <span aria-hidden className="relative h-5 w-5 shrink-0 rounded-full border-2 border-current">
                      {selected && <PenTick className="absolute -left-1 -top-2.5 h-7 w-7 text-brand-text" />}
                    </span>
                    <PersonTag people={receipt.people} personId={p.id} />
                  </button>
                )
              })}
              {receipt.people.length === 0 && <span className="text-sm text-subtle">Add people first.</span>}
            </div>
            {!payer && receipt.people.length > 0 && <p className="mt-2 text-[13px] text-subtle">Pick who paid to track who&apos;s paid them back.</p>}
          </>
        ) : (
          <p className="mt-2 text-[15px]">{payer ? `${payer.name} paid. Pay them back your share.` : "Not set yet."}</p>
        )}
      </section>

      <section aria-label="What everyone owes">
        <SectionTitle aside={payer ? `${money.owed(settlement.collectedInCents)} back · ${money.owed(settlement.outstandingInCents)} to go` : undefined}>
          What everyone owes
        </SectionTitle>
        {receipt.people.length === 0 ? (
          <p className="py-6 text-sm text-subtle">Nobody has joined yet. Share the bill so people can claim their items.</p>
        ) : (
          <ul className="mt-2">
            {settlement.entries.map((entry, index) => {
              const person = split.people.find((p) => p.personId === entry.personId)!
              const isOpen = expanded === entry.personId
              const isMe = entry.personId === meId
              // Paying back only means something once we know who to pay; a payment can always be undone.
              const canMark = entry.status !== "payer" && (entry.shareInCents !== 0 || entry.paidInCents !== 0) && (Boolean(payer) || entry.paidInCents !== 0)
              const isPaid = entry.status === "paid" || entry.status === "partly-paid" || entry.status === "overpaid"
              return (
                <li key={entry.personId}>
                  <button
                    type="button"
                    onClick={() => setExpanded(isOpen ? null : entry.personId)}
                    aria-expanded={isOpen}
                    aria-label={`${entry.name}'s breakdown`}
                    className="flex min-h-[60px] w-full items-center gap-3 py-2 text-left"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <PersonTag people={receipt.people} personId={entry.personId} className="h-7 px-2 text-[15px]" />
                        {isMe && <Hand>(you)</Hand>}
                      </span>
                      <span className="mt-1 block">
                        <StatusPill entry={entry} payerName={payer?.name} />
                      </span>
                    </span>
                    <span className={cn("text-lg font-semibold tabular-nums", entry.status === "paid" && "text-subtle line-through decoration-2")}>
                      {money.share(entry.personId, entry.shareInCents)}
                      {money.home && entry.shareInCents !== 0 && <span className="block text-[13px] font-normal text-subtle">{money.bill(entry.shareInCents)}</span>}
                    </span>
                    <ChevronDown className={cn("h-5 w-5 shrink-0 text-subtle transition-transform", isOpen && "rotate-180")} />
                  </button>

                  {isOpen && (
                    <div className="mb-4 space-y-1 border-l-2 border-ink/15 pl-4 text-[15px]">
                      {person.lines.length === 0 && <p className="text-sm text-subtle">Nothing claimed yet.</p>}
                      {person.lines.map((line) => (
                        <div key={line.id}>
                          <Line label={<span className="uppercase">{line.name}</span>} value={money.bill(line.amountInCents)} />
                          {line.detail && <span className="block text-[13px] text-subtle">{line.detail}</span>}
                        </div>
                      ))}
                      {isPaid && entry.paidAt && (
                        <p className="pt-1">
                          <Hand>
                            Paid {money.owed(entry.paidInCents)} on {new Date(entry.paidAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                          </Hand>
                        </p>
                      )}
                      {canMark && (
                        <div className="flex flex-wrap gap-2 pt-2">
                          {isPaid ? (
                            <>
                              {entry.status !== "paid" && (
                                <Button size="sm" variant="secondary" onClick={() => dispatch({ type: "payment.mark", personId: entry.personId, paid: true })}>
                                  Update to {money.share(entry.personId, entry.shareInCents)}
                                </Button>
                              )}
                              <Button size="sm" variant="ghost" onClick={() => dispatch({ type: "payment.mark", personId: entry.personId, paid: false })}>
                                Undo paid
                              </Button>
                            </>
                          ) : (
                            <Button size="sm" onClick={() => dispatch({ type: "payment.mark", personId: entry.personId, paid: true })}>
                              <CheckCircle2 /> {isMe ? "I've paid" : `Mark ${entry.name} as paid`}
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
        )}
      </section>

      {settlement.isSettled && payer && (
        <div className="flex flex-col items-center gap-3 py-2 text-center">
          <Stamp rotate={-4} className="text-xl">
            All square
          </Stamp>
          <p className="text-sm">All square. Everyone has paid {payer.name} back.</p>
        </div>
      )}

      <section className="space-y-3" aria-label="Actions">
        <Button variant="outline" className="w-full" onClick={onCopySummary}>
          <ClipboardCopy /> Copy summary for the group chat
        </Button>
        {isOwner &&
          (locked ? (
            <Button variant="ghost" className="w-full" onClick={() => dispatch({ type: "bill.lock", locked: false })}>
              <LockOpen /> Reopen splits
            </Button>
          ) : (
            <div>
              <Button className="w-full" onClick={onFinalise}>
                <Lock /> Finalise splits
              </Button>
              <p className="mt-2 text-center text-[13px] text-subtle">
                Stops anyone changing who had what. You can reopen it.
                {!split.isFullyAllocated && ` ${money.bill(split.unallocated.totalInCents)} still isn't claimed.`}
              </p>
            </div>
          ))}
        {!isOwner && locked && (
          <p className="flex items-center justify-center gap-2 text-[13px] text-subtle">
            <Lock className="h-4 w-4" /> Splits are final. You can still mark payments.
          </p>
        )}
      </section>
    </div>
  )
}
