"use client"

import { useState } from "react"
import { CheckCircle2, ChevronDown, ClipboardCopy, Lock, LockOpen } from "lucide-react"
import type { Receipt } from "@/lib/types"
import type { SplitResult } from "@/lib/split/engine"
import type { Settlement, SettlementEntry } from "@/lib/split/settlement"
import type { Op, Role } from "@/lib/split/ops"
import type { DispatchResult } from "@/lib/client/bill-sync"
import { formatCurrency } from "@/lib/money"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { PersonAvatar, Pill } from "./primitives"

function StatusPill({ entry, payerName }: { entry: SettlementEntry; payerName?: string }) {
  switch (entry.status) {
    case "payer":
      return <Pill tone="black">Paid the bill</Pill>
    case "paid":
      return <Pill tone="green">Paid back</Pill>
    case "partly-paid":
      return <Pill tone="amber">Owes {formatCurrency(entry.outstandingInCents)} more</Pill>
    case "overpaid":
      return <Pill tone="blue">Owed {formatCurrency(-entry.outstandingInCents)} back</Pill>
    case "nothing-owed":
      return <Pill>Nothing to pay</Pill>
    case "owes":
      return payerName ? <Pill tone="amber">Owes {payerName}</Pill> : null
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
}: {
  receipt: Receipt
  split: SplitResult
  settlement: Settlement
  role: Role
  meId: string | null
  dispatch: (...ops: Op[]) => DispatchResult
  onOpenLine: (id: string) => void
  onCopySummary: () => void
}) {
  const [expanded, setExpanded] = useState<string | null>(meId)
  const [confirmLock, setConfirmLock] = useState(false)
  const isOwner = role === "owner"
  const locked = Boolean(receipt.isSettled)
  const payer = receipt.people.find((p) => p.id === settlement.payerId)
  const claimedRatio = split.totalInCents === 0 ? 1 : Math.min(1, Math.max(0, split.allocatedInCents / split.totalInCents))

  return (
    <div className="space-y-4 px-3 py-3">
      {/* Progress */}
      <section aria-label="Claim progress">
        <div className="flex items-baseline justify-between text-xs text-gray-600">
          <span>{split.isFullyAllocated ? "Everything is claimed" : "Claimed so far"}</span>
          <span className="font-mono tabular-nums">
            {formatCurrency(split.allocatedInCents)} / {formatCurrency(split.totalInCents)}
          </span>
        </div>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-gray-200" role="progressbar" aria-valuenow={Math.round(claimedRatio * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className={cn("h-full rounded-full transition-all", split.isFullyAllocated ? "bg-green-600" : "bg-amber-400")} style={{ width: `${claimedRatio * 100}%` }} />
        </div>
      </section>

      {split.unallocated.totalInCents !== 0 && (
        <section className="rounded-md border border-amber-300 bg-amber-50 p-3" aria-label="Still to claim">
          <div className="flex items-baseline justify-between text-sm font-bold text-amber-900">
            <span>Still to claim</span>
            <span className="font-mono tabular-nums">{formatCurrency(split.unallocated.totalInCents)}</span>
          </div>
          <p className="mt-1 text-xs text-amber-800">Totals below are incomplete until these are claimed. Tap one to split it.</p>
          <ul className="mt-2 space-y-1">
            {split.unallocated.lines.map((line) => (
              <li key={line.id}>
                <button type="button" onClick={() => onOpenLine(line.id)} className="flex w-full items-baseline justify-between gap-2 rounded px-1 py-1 text-left text-xs text-amber-900 hover:bg-amber-100">
                  <span className="truncate underline decoration-dotted underline-offset-2">
                    {line.name}
                    {line.detail && <span className="ml-1 text-amber-700 no-underline">({line.detail})</span>}
                  </span>
                  <span className="font-mono tabular-nums">{formatCurrency(line.amountInCents)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Who paid */}
      <section aria-label="Who paid the bill">
        <div className="text-[11px] uppercase tracking-wide text-gray-500">Who paid the bill?</div>
        {isOwner ? (
          <>
            <div className="mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Who paid the bill">
              {receipt.people.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={settlement.payerId === p.id}
                  onClick={() => dispatch({ type: "bill.setPayer", personId: settlement.payerId === p.id ? null : p.id })}
                  className={cn(
                    "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition",
                    settlement.payerId === p.id ? "border-black bg-black text-white" : "border-gray-300 bg-white hover:border-gray-500"
                  )}
                >
                  <PersonAvatar people={receipt.people} personId={p.id} size="sm" className="ring-0" />
                  {p.name}
                </button>
              ))}
              {receipt.people.length === 0 && <span className="text-xs text-gray-500">Add people first.</span>}
            </div>
            {!payer && receipt.people.length > 0 && <p className="mt-1.5 text-xs text-gray-500">Pick who paid to track who&apos;s paid them back.</p>}
          </>
        ) : (
          <p className="mt-1 text-sm">{payer ? `${payer.name} paid — pay them back your share.` : "Not set yet."}</p>
        )}
      </section>

      {/* People */}
      <section aria-label="What everyone owes">
        <div className="flex items-baseline justify-between text-[11px] uppercase tracking-wide text-gray-500">
          <span>What everyone owes</span>
          {payer && <span className="normal-case">{formatCurrency(settlement.collectedInCents)} paid back · {formatCurrency(settlement.outstandingInCents)} to go</span>}
        </div>
        {receipt.people.length === 0 ? (
          <p className="py-4 text-center text-sm text-gray-500">Nobody has joined yet. Share the bill so people can claim their items.</p>
        ) : (
          <ul className="mt-1 divide-y divide-dashed divide-gray-200">
            {settlement.entries.map((entry) => {
              const person = split.people.find((p) => p.personId === entry.personId)!
              const isOpen = expanded === entry.personId
              const isMe = entry.personId === meId
              // Paying back only means something once we know who to pay; an existing payment can always be undone.
              const canMark = entry.status !== "payer" && (entry.shareInCents !== 0 || entry.paidInCents !== 0) && (Boolean(payer) || entry.paidInCents !== 0)
              const isPaid = entry.status === "paid" || entry.status === "partly-paid" || entry.status === "overpaid"
              return (
                <li key={entry.personId} className={cn("py-2", isMe && "bg-amber-50/50")}>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setExpanded(isOpen ? null : entry.personId)}
                      aria-expanded={isOpen}
                      aria-label={`${entry.name}'s breakdown`}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <PersonAvatar people={receipt.people} personId={entry.personId} />
                      <span className="min-w-0 flex-1">
                        <span className={cn("block truncate text-sm", isMe && "font-bold")}>
                          {entry.name}
                          {isMe && <span className="ml-1 text-xs font-normal text-gray-400">(you)</span>}
                        </span>
                        <StatusPill entry={entry} payerName={payer?.name} />
                      </span>
                      <span className="font-mono text-base font-bold tabular-nums">{formatCurrency(entry.shareInCents)}</span>
                      <ChevronDown className={cn("h-4 w-4 shrink-0 text-gray-400 transition", isOpen && "rotate-180")} />
                    </button>
                  </div>

                  {isOpen && (
                    <div className="ml-9 mt-2 space-y-1 text-xs">
                      {person.lines.length === 0 && <p className="text-gray-500">Nothing claimed yet.</p>}
                      {person.lines.map((line) => (
                        <div key={line.id} className="flex justify-between gap-2">
                          <span className="truncate">
                            {line.name}
                            {line.detail && <span className="ml-1 text-gray-400">({line.detail})</span>}
                          </span>
                          <span className="font-mono tabular-nums">{formatCurrency(line.amountInCents)}</span>
                        </div>
                      ))}
                      {isPaid && entry.paidAt && (
                        <p className="pt-1 text-gray-500">
                          Paid {formatCurrency(entry.paidInCents)} on {new Date(entry.paidAt).toLocaleDateString()}
                        </p>
                      )}
                      {canMark && (
                        <div className="pt-2">
                          {isPaid ? (
                            <div className="flex gap-2">
                              {entry.status !== "paid" && (
                                <Button size="sm" variant="outline" onClick={() => dispatch({ type: "payment.mark", personId: entry.personId, paid: true })}>
                                  Update to {formatCurrency(entry.shareInCents)}
                                </Button>
                              )}
                              <Button size="sm" variant="ghost" onClick={() => dispatch({ type: "payment.mark", personId: entry.personId, paid: false })}>
                                Undo paid
                              </Button>
                            </div>
                          ) : (
                            <Button size="sm" onClick={() => dispatch({ type: "payment.mark", personId: entry.personId, paid: true })}>
                              <CheckCircle2 className="h-4 w-4" /> {isMe ? "I've paid" : `Mark ${entry.name} as paid`}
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

      {settlement.isSettled && settlement.payerId && (
        <p className="flex items-center justify-center gap-2 rounded-md bg-green-700 py-2 text-xs font-bold uppercase tracking-widest text-white">
          <CheckCircle2 className="h-4 w-4" /> All square
        </p>
      )}

      <div className="flex flex-col gap-2 border-t border-dashed border-gray-300 pt-3">
        <Button variant="outline" onClick={onCopySummary}>
          <ClipboardCopy className="h-4 w-4" /> Copy summary for the group chat
        </Button>
        {isOwner &&
          (locked ? (
            <Button variant="ghost" onClick={() => dispatch({ type: "bill.lock", locked: false })}>
              <LockOpen className="h-4 w-4" /> Reopen splits
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => setConfirmLock(true)}>
              <Lock className="h-4 w-4" /> Finalise splits
            </Button>
          ))}
        {!isOwner && locked && (
          <p className="flex items-center justify-center gap-1.5 text-xs text-gray-500">
            <Lock className="h-3.5 w-3.5" /> Splits are final. You can still mark payments.
          </p>
        )}
      </div>

      <Dialog open={confirmLock} onOpenChange={setConfirmLock}>
        <DialogContent className="max-w-sm font-mono">
          <DialogTitle className="text-base uppercase">Finalise splits?</DialogTitle>
          <DialogDescription className="text-sm">
            Nobody will be able to change who had what. People can still mark that they&apos;ve paid, and you can reopen it any time.
            {!split.isFullyAllocated && (
              <span className="mt-2 block font-bold text-amber-700">
                {formatCurrency(split.unallocated.totalInCents)} still isn&apos;t claimed by anyone.
              </span>
            )}
          </DialogDescription>
          <div className="flex gap-2">
            <Button variant="ghost" className="flex-1" onClick={() => setConfirmLock(false)}>
              Cancel
            </Button>
            <Button
              className="flex-1"
              onClick={() => {
                dispatch({ type: "bill.lock", locked: true })
                setConfirmLock(false)
              }}
            >
              Finalise
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
