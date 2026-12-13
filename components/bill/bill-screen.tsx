"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { ArrowLeft, Check, ChevronRight, Loader2, Lock, Plus, Share2, Smartphone } from "lucide-react"
import type { Person, ReceiptLineItem } from "@/lib/types"
import type { Op } from "@/lib/split/ops"
import type { UseBill } from "@/hooks/use-bill"
import type { DispatchResult } from "@/lib/client/bill-sync"
import { computeSplit } from "@/lib/split/engine"
import { computeSettlement } from "@/lib/split/settlement"
import { summaryText } from "@/lib/split/summary-text"
import { formatCurrency } from "@/lib/money"
import { generateId } from "@/lib/id"
import { shareUrl } from "@/lib/client/api"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { Barcode, fieldClass, Hand, Line, PenTick, PersonAvatar, Rule, Stamp } from "./primitives"
import { ItemList } from "./item-list"
import { SummaryPanel } from "./summary-panel"
import { SplitEditor } from "./split-editor"
import { ShareSheet } from "./share-sheet"
import { PersonDialog } from "./person-dialog"
import { EditItems } from "./edit-items"

export type ReadyBill = Extract<UseBill, { status: "ready" }>

export type Notify = (message: string, tone?: "error" | "info", undo?: () => void) => void

type Tab = "items" | "summary" | "edit"

function SyncStatus({ bill }: { bill: ReadyBill }) {
  const [icon, label] = bill.receipt.isSettled
    ? [<Lock key="i" className="h-3.5 w-3.5" />, "Finalised"]
    : !bill.isShared
      ? [<Smartphone key="i" className="h-3.5 w-3.5" />, "Not shared yet"]
      : bill.pendingCount > 0
        ? [<Loader2 key="i" className="h-3.5 w-3.5 animate-spin" />, "Saving…"]
        : bill.isLive
          ? [<span key="i" className="h-2 w-2 animate-pulse rounded-full bg-current" />, "Live"]
          : [<Check key="i" className="h-3.5 w-3.5" />, "Saved"]
  return (
    <span className="caps inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] font-medium text-counter-ink">
      {icon}
      {label}
    </span>
  )
}

/**
 * The bill, for owners and guests alike. What differs by role is only which actions are
 * offered; the server enforces the same rules.
 */
export function BillScreen({
  bill,
  me,
  onSetMe,
  notify,
}: {
  bill: ReadyBill
  me: Person | null
  onSetMe: (person: Person | null) => void
  notify: Notify
}) {
  const { receipt, role, dispatch } = bill
  const split = useMemo(() => computeSplit(receipt), [receipt])
  const settlement = useMemo(() => computeSettlement(receipt, split), [receipt, split])
  const isOwner = role === "owner"
  const locked = Boolean(receipt.isSettled)
  const meId = me?.id ?? null

  const [tab, setTab] = useState<Tab>("items")
  const [editing, setEditing] = useState<string | null>(null)
  const [sharing, setSharing] = useState(false)
  const [personId, setPersonId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState("")
  const [addError, setAddError] = useState<string | null>(null)

  const myTotal = meId ? (split.people.find((p) => p.personId === meId)?.totalInCents ?? 0) : 0
  const selectedPerson = receipt.people.find((p) => p.id === personId)
  const editingExists = editing && (receipt.lineItems.some((i) => i.id === editing) || receipt.adjustments.some((a) => a.id === editing))
  const claimedRatio = split.totalInCents === 0 ? 1 : Math.min(1, Math.max(0, split.allocatedInCents / split.totalInCents))

  const run = (...ops: Op[]): DispatchResult => {
    const result = dispatch(...ops)
    if (!result.ok) notify(result.error, "error")
    return result
  }

  const addPerson = (name: string): DispatchResult => dispatch({ type: "person.add", person: { id: generateId(), name } })

  const toggleMine = (item: ReceiptLineItem, portions: number) => {
    if (!meId) return
    run({ type: "item.claim", itemId: item.id, personId: meId, portions })
  }

  // Finalising is reversible, so it happens at once with an Undo rather than a confirm step.
  const finalise = () => {
    if (run({ type: "bill.lock", locked: true }).ok) {
      notify("Splits are final. Payments can still be marked.", "info", () => run({ type: "bill.lock", locked: false }))
    }
  }

  const copySummary = async () => {
    const link = receipt.shareKey ? shareUrl(receipt.shareKey) : undefined
    try {
      await navigator.clipboard.writeText(summaryText(receipt, split, settlement, link))
      notify("Summary copied. Paste it in the group chat.")
    } catch {
      notify("Couldn't copy to the clipboard.", "error")
    }
  }

  const title = receipt.metadata.businessName || receipt.billName || "Bill"
  const date = receipt.metadata.dateAsISOString ? new Date(receipt.metadata.dateAsISOString) : null
  const dateText =
    date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : null

  const tabs: [Tab, string][] = [["items", "Items"], ["summary", "Summary"], ...(isOwner ? ([["edit", "Edit"]] as [Tab, string][]) : [])]
  const showShareBar = Boolean(me) && tab === "items"

  return (
    <div className={cn("min-h-dvh bg-counter", showShareBar ? "pb-[calc(96px+env(safe-area-inset-bottom))]" : "pb-10")}>
      <div className="mx-auto max-w-[460px] px-3 pt-[max(0.5rem,env(safe-area-inset-top))]">
        {/* On the counter, above the receipt */}
        <div className="flex h-14 items-center justify-between gap-2">
          <Link href="/" aria-label="All bills" className="paper flex h-11 w-11 items-center justify-center shadow-sm transition-transform active:translate-y-px">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <SyncStatus bill={bill} />
          {isOwner || receipt.shareKey ? (
            <button
              type="button"
              onClick={() => setSharing(true)}
              className="flex h-11 items-center gap-2 bg-ink px-4 text-[13px] font-semibold uppercase tracking-[0.08em] text-page shadow-sm transition-transform active:translate-y-px dark:bg-page dark:text-ink"
            >
              <Share2 className="h-4 w-4" />
              {bill.isShared ? "Invite" : "Share"}
            </button>
          ) : (
            <span className="w-11" />
          )}
        </div>

        <div className="paper-shadow mt-2">
          <article className="paper torn-both relative">
            {/* Till header */}
            <header className="relative px-5 pb-5 pt-8 text-center">
              <p className="caps text-[13px] text-subtle">Split // it</p>
              <h1 className="mt-2 break-words text-[28px] font-bold uppercase leading-[1.1] tracking-[0.03em]">{title}</h1>
              {receipt.metadata.businessName && receipt.billName && <p className="mt-1.5 text-[15px]">{receipt.billName}</p>}
              <p className="mt-1 text-sm uppercase text-subtle">
                {[dateText, `No. ${receipt.id.slice(0, 6)}`].filter(Boolean).join("  ·  ")}
              </p>
              {locked && (
                <Stamp rotate={10} className="absolute right-3 top-6 text-base">
                  Final
                </Stamp>
              )}
            </header>

            <Rule className="mx-5" />

            {/* Key figures */}
            <section className="px-5 py-4" aria-label="Bill overview">
              <Line label={<span className="caps text-[13px] font-semibold">Bill total</span>} value={<span className="text-lg font-bold">{formatCurrency(split.totalInCents)}</span>} />
              <Line
                className="mt-1"
                label={<span className="caps text-[13px] font-semibold">Left to claim</span>}
                value={
                  split.isFullyAllocated ? (
                    <span className="inline-flex items-center gap-1 text-lg font-bold">
                      None <PenTick className="h-6 w-6 text-brand-text" />
                    </span>
                  ) : (
                    <span className="text-lg font-bold">{formatCurrency(split.unallocated.totalInCents)}</span>
                  )
                }
              />
              <div className="mt-3 flex items-center gap-3">
                <div
                  className="h-3.5 flex-1 border-2 border-ink p-[2px]"
                  role="progressbar"
                  aria-label="Claimed so far"
                  aria-valuenow={Math.round(claimedRatio * 100)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full transition-[width] duration-300"
                    style={{
                      width: `${claimedRatio * 100}%`,
                      backgroundImage: "repeating-linear-gradient(90deg, rgb(var(--ink)) 0 5px, transparent 5px 7px)",
                    }}
                  />
                </div>
                <span className="w-12 text-right text-[13px] font-semibold tabular-nums">{Math.round(claimedRatio * 100)}%</span>
              </div>
            </section>

            <Rule className="mx-5" />

            {/* People */}
            <section className="px-5 py-4" aria-label="People">
              <p className="text-[13px] text-subtle">
                <span className="caps mr-2 font-semibold text-ink">Guests</span>
                {receipt.people.length === 0 ? "Add the people who were there." : me ? null : "Which one are you? Tap your name to claim with one tap."}
              </p>
              <div className="mt-3 flex flex-wrap gap-2" aria-label="People on this bill">
                {receipt.people.map((person) => (
                  <button
                    key={person.id}
                    type="button"
                    onClick={() => setPersonId(person.id)}
                    className={cn(
                      "flex h-11 max-w-full items-center gap-2 border-2 pl-1 pr-3 text-[15px] transition-colors",
                      person.id === meId ? "border-ink bg-ink/[0.04]" : "border-ink/15 hover:border-ink/40"
                    )}
                  >
                    <PersonAvatar people={receipt.people} personId={person.id} size="sm" className="h-8 w-8" />
                    <span className="truncate">{person.name}</span>
                    {person.id === meId && <Hand className="text-[19px]">(you)</Hand>}
                  </button>
                ))}
                {!locked &&
                  (adding ? (
                    <form
                      className="flex items-center gap-2"
                      onSubmit={(e) => {
                        e.preventDefault()
                        if (!newName.trim()) return setAdding(false)
                        const result = addPerson(newName)
                        if (result.ok) {
                          setNewName("")
                          setAddError(null)
                        } else setAddError(result.error)
                      }}
                    >
                      <input
                        autoFocus
                        aria-label="New person's name"
                        value={newName}
                        maxLength={60}
                        enterKeyHint="done"
                        onChange={(e) => (setNewName(e.target.value), setAddError(null))}
                        onBlur={() => !newName.trim() && setAdding(false)}
                        placeholder="Name"
                        className={cn(fieldClass, "w-40", addError && "border-danger")}
                      />
                      <button type="submit" className="h-11 bg-ink px-4 text-[13px] font-semibold uppercase tracking-[0.08em] text-page">
                        Add
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAdding(true)}
                      className="flex h-11 items-center gap-1.5 border-2 border-dashed border-ink/30 px-3 text-[13px] font-semibold uppercase tracking-[0.06em] transition-colors hover:border-ink/60"
                    >
                      <Plus className="h-4 w-4" /> Add person
                    </button>
                  ))}
              </div>
              {addError && (
                <p role="alert" className="mt-2 text-sm text-danger-text">
                  {addError}
                </p>
              )}
            </section>

            {/* Tabs, stuck to the top while scrolling */}
            <nav className="paper sticky top-0 z-20 after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-4 after:bg-gradient-to-b after:from-page after:to-transparent">
              <Rule className="mx-5" />
              <div role="tablist" aria-label="Bill sections" className="flex gap-1 px-4 py-2">
                {tabs.map(([value, label]) => (
                  <button
                    key={value}
                    role="tab"
                    type="button"
                    aria-selected={tab === value}
                    onClick={() => setTab(value)}
                    className={cn(
                      "h-10 flex-1 text-[13px] font-semibold uppercase tracking-[0.1em] transition-colors",
                      tab === value ? "bg-ink text-page" : "text-subtle hover:text-ink"
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <Rule className="mx-5" />
            </nav>

            <main role="tabpanel">
              {tab === "items" && (
                <>
                  {locked && (
                    <p className="mx-5 mt-4 flex items-start gap-2 border-2 border-danger/50 px-3 py-2.5 text-sm text-danger-text">
                      <Lock className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>Splits are final. {isOwner ? "Reopen them from Summary to make changes." : "Ask the organiser if something needs changing."}</span>
                    </p>
                  )}
                  <ItemList receipt={receipt} split={split} meId={meId} onToggleMine={toggleMine} onOpen={setEditing} />
                </>
              )}
              {tab === "summary" && (
                <SummaryPanel
                  receipt={receipt}
                  split={split}
                  settlement={settlement}
                  role={role}
                  meId={meId}
                  dispatch={run}
                  onOpenLine={setEditing}
                  onCopySummary={copySummary}
                  onFinalise={finalise}
                />
              )}
              {tab === "edit" && isOwner && <EditItems receipt={receipt} dispatch={run} onDone={() => setTab("items")} />}
            </main>

            {/* Receipt footer */}
            <footer className="px-5 pb-10 pt-4 text-center">
              <Barcode value={receipt.id} />
              <p className="caps mt-2 text-[13px] text-subtle">{receipt.id.slice(0, 12)}</p>
              <p className="caps mt-4 text-[13px] font-semibold">Thank you · Come again</p>
            </footer>
          </article>
        </div>
      </div>

      {/* Your share: a torn-off stub, always in reach while claiming */}
      {showShareBar && me && (
        <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[460px] px-3">
          <div className="paper-shadow">
            <button
              type="button"
              onClick={() => setTab("summary")}
              className="paper torn-top flex min-h-[84px] w-full items-center gap-3 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-4 text-left"
            >
              <PersonAvatar people={receipt.people} personId={me.id} />
              <span className="min-w-0 flex-1">
                <span className="caps block text-[13px] font-bold">Your share</span>
                <span className="block truncate text-[13px] text-subtle">
                  {split.isFullyAllocated ? "Everything's claimed. See who to pay" : `Total so far · ${formatCurrency(split.unallocated.totalInCents)} unclaimed`}
                </span>
              </span>
              <span className="text-2xl font-bold tabular-nums">{formatCurrency(myTotal)}</span>
              <ChevronRight className="h-5 w-5 shrink-0" />
            </button>
          </div>
        </div>
      )}
      <Dialog open={Boolean(editingExists)} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogTitle className="sr-only">Split</DialogTitle>
          {editingExists && (
            <SplitEditor
              key={editing}
              receipt={receipt}
              targetId={editing!}
              role={role}
              meId={meId}
              onSave={(splitting) => dispatch({ type: "split.set", targetId: editing!, splitting })}
              onAddPerson={addPerson}
              onClose={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={sharing} onOpenChange={setSharing}>
        <DialogContent>
          <DialogTitle className="sr-only">Share</DialogTitle>
          <ShareSheet
            receipt={receipt}
            role={role}
            isShared={bill.isShared}
            meId={meId}
            onShare={bill.share}
            onReset={bill.resetShareLink}
            onError={(message) => notify(message, "error")}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(selectedPerson)} onOpenChange={(open) => !open && setPersonId(null)}>
        <DialogContent>
          <DialogTitle className="sr-only">Person</DialogTitle>
          {selectedPerson && (
            <PersonDialog
              key={selectedPerson.id}
              receipt={receipt}
              split={split}
              person={selectedPerson}
              role={role}
              meId={meId}
              onRename={(name) => dispatch({ type: "person.rename", personId: selectedPerson.id, name })}
              onRemove={() => {
                const result = dispatch({ type: "person.remove", personId: selectedPerson.id })
                if (result.ok && selectedPerson.id === meId) onSetMe(null)
                return result
              }}
              onSetMe={onSetMe}
              onClose={() => setPersonId(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
