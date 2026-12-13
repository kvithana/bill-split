"use client"

import { useState } from "react"
import { CheckCircle2, ChevronDown, ChevronRight, ClipboardCopy, Lock, LockOpen } from "lucide-react"
import type { Receipt } from "@/lib/types"
import type { SplitResult } from "@/lib/split/engine"
import type { Settlement, SettlementEntry } from "@/lib/split/settlement"
import type { Op, Role } from "@/lib/split/ops"
import type { DispatchResult } from "@/lib/client/bill-sync"
import { formatCurrency } from "@/lib/money"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { PersonAvatar, Pill, SectionTitle } from "./primitives"

function StatusPill({ entry, payerName }: { entry: SettlementEntry; payerName?: string }) {
  switch (entry.status) {
    case "payer":
      return <Pill tone="brand">Paid the bill</Pill>
    case "paid":
      return <Pill tone="solid">Paid back</Pill>
    case "partly-paid":
      return <Pill tone="danger">Owes {formatCurrency(entry.outstandingInCents)} more</Pill>
    case "overpaid":
      return <Pill tone="brand">Owed {formatCurrency(-entry.outstandingInCents)} back</Pill>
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
  const [expanded, setExpanded] = useState<string | null>(meId)
  const isOwner = role === "owner"
  const locked = Boolean(receipt.isSettled)
  const payer = receipt.people.find((p) => p.id === settlement.payerId)

  return (
    <div className="space-y-8 px-4 pb-10 pt-5">
      {split.unallocated.totalInCents !== 0 && (
        <section className="rounded-2xl bg-zone p-4" aria-label="Still to claim">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-display text-lg font-semibold">Still to claim</h2>
            <span className="font-display text-lg font-semibold text-brand-text tabular-nums">{formatCurrency(split.unallocated.totalInCents)}</span>
          </div>
          <p className="mt-1 text-[15px] text-subtle">Totals below go up as these are claimed. Tap one to split it.</p>
          <ul className="mt-2 divide-y divide-line/70">
            {split.unallocated.lines.map((line) => (
              <li key={line.id}>
                <button type="button" onClick={() => onOpenLine(line.id)} className="flex min-h-11 w-full items-center gap-3 py-2 text-left">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px]">{line.name}</span>
                    {line.detail && <span className="block truncate text-sm text-subtle">{line.detail}</span>}
                  </span>
                  <span className="text-[15px] tabular-nums">{formatCurrency(line.amountInCents)}</span>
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
            <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label="Who paid the bill">
              {receipt.people.map((p) => {
                const selected = settlement.payerId === p.id
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => dispatch({ type: "bill.setPayer", personId: selected ? null : p.id })}
                    className={cn(
                      "flex h-11 items-center gap-2 rounded-full border pl-1 pr-4 text-[15px] transition-colors",
                      selected ? "border-brand bg-brand text-white" : "border-line bg-page hover:border-subtle/50"
                    )}
                  >
                    <PersonAvatar people={receipt.people} personId={p.id} size="sm" className="h-9 w-9" />
                    {p.name}
                  </button>
                )
              })}
              {receipt.people.length === 0 && <span className="text-[15px] text-subtle">Add people first.</span>}
            </div>
            {!payer && receipt.people.length > 0 && <p className="mt-2 text-[15px] text-subtle">Pick who paid to track who&apos;s paid them back.</p>}
          </>
        ) : (
          <p className="mt-1 text-base">{payer ? `${payer.name} paid. Pay them back your share.` : "Not set yet."}</p>
        )}
      </section>

      <section aria-label="What everyone owes">
        <SectionTitle aside={payer ? `${formatCurrency(settlement.collectedInCents)} back · ${formatCurrency(settlement.outstandingInCents)} to go` : undefined}>
          What everyone owes
        </SectionTitle>
        {receipt.people.length === 0 ? (
          <p className="py-6 text-[15px] text-subtle">Nobody has joined yet. Share the bill so people can claim their items.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line border-y border-line">
            {settlement.entries.map((entry) => {
              const person = split.people.find((p) => p.personId === entry.personId)!
              const isOpen = expanded === entry.personId
              const isMe = entry.personId === meId
              // Paying back only means something once we know who to pay; a payment can always be undone.
              const canMark = entry.status !== "payer" && (entry.shareInCents !== 0 || entry.paidInCents !== 0) && (Boolean(payer) || entry.paidInCents !== 0)
              const isPaid = entry.status === "paid" || entry.status === "partly-paid" || entry.status === "overpaid"
              return (
                <li key={entry.personId} className="py-1">
                  <button
                    type="button"
                    onClick={() => setExpanded(isOpen ? null : entry.personId)}
                    aria-expanded={isOpen}
                    aria-label={`${entry.name}'s breakdown`}
                    className="flex min-h-[64px] w-full items-center gap-3 py-2 text-left"
                  >
                    <PersonAvatar people={receipt.people} personId={entry.personId} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-medium">
                        {entry.name}
                        {isMe && <span className="font-normal text-subtle"> (you)</span>}
                      </span>
                      <span className="mt-0.5 block">
                        <StatusPill entry={entry} payerName={payer?.name} />
                      </span>
                    </span>
                    <span className="font-display text-xl font-semibold tabular-nums">{formatCurrency(entry.shareInCents)}</span>
                    <ChevronDown className={cn("h-5 w-5 shrink-0 text-subtle transition-transform", isOpen && "rotate-180")} />
                  </button>

                  {isOpen && (
                    <div className="mb-3 ml-12 space-y-1.5 text-[15px]">
                      {person.lines.length === 0 && <p className="text-subtle">Nothing claimed yet.</p>}
                      {person.lines.map((line) => (
                        <div key={line.id} className="flex justify-between gap-3">
                          <span className="min-w-0">
                            {line.name}
                            {line.detail && <span className="text-subtle"> · {line.detail}</span>}
                          </span>
                          <span className="tabular-nums">{formatCurrency(line.amountInCents)}</span>
                        </div>
                      ))}
                      {isPaid && entry.paidAt && (
                        <p className="pt-1 text-sm text-subtle">
                          Paid {formatCurrency(entry.paidInCents)} on {new Date(entry.paidAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}
                        </p>
                      )}
                      {canMark && (
                        <div className="flex flex-wrap gap-2 pt-2">
                          {isPaid ? (
                            <>
                              {entry.status !== "paid" && (
                                <Button size="sm" variant="secondary" onClick={() => dispatch({ type: "payment.mark", personId: entry.personId, paid: true })}>
                                  Update to {formatCurrency(entry.shareInCents)}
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
        <p className="flex items-center gap-3 rounded-2xl bg-brand p-4 text-base font-medium text-white">
          <CheckCircle2 className="h-6 w-6 shrink-0" /> All square. Everyone has paid {payer.name} back.
        </p>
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
              <Button variant="secondary" className="w-full" onClick={onFinalise}>
                <Lock /> Finalise splits
              </Button>
              <p className="mt-2 text-center text-sm text-subtle">
                Stops anyone changing who had what. You can reopen it.
                {!split.isFullyAllocated && ` ${formatCurrency(split.unallocated.totalInCents)} still isn't claimed.`}
              </p>
            </div>
          ))}
        {!isOwner && locked && (
          <p className="flex items-center justify-center gap-2 text-sm text-subtle">
            <Lock className="h-4 w-4" /> Splits are final. You can still mark payments.
          </p>
        )}
      </section>
    </div>
  )
}
