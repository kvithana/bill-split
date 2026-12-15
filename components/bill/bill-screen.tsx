"use client"

import { useMemo, useState } from "react"
import { motion } from "framer-motion"
import Link from "next/link"
import { ArrowLeft, Check, ChevronRight, Loader2, Lock, Plus, Share2, Smartphone } from "lucide-react"
import type { Person, ReceiptLineItem } from "@/lib/types"
import type { Op } from "@/lib/split/ops"
import type { UseBill } from "@/hooks/use-bill"
import type { DispatchResult } from "@/lib/client/bill-sync"
import { computeSplit } from "@/lib/split/engine"
import { computeSettlement } from "@/lib/split/settlement"
import { summaryText } from "@/lib/split/summary-text"
import { makeMoney } from "@/lib/currency"
import { MoneyProvider } from "./money"
import { generateId } from "@/lib/id"
import { shareUrl } from "@/lib/client/api"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { Barcode, fieldClass, Hand, PersonTag, Rule, Stamp } from "./primitives"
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
  const money = useMemo(() => makeMoney(receipt, split), [receipt, split])
  const isOwner = role === "owner"
  const locked = Boolean(receipt.isSettled)
  const meId = me?.id ?? null

  const [tab, setTabState] = useState<Tab>("items")
  const [tabDirection, setTabDirection] = useState<"left" | "right">("right")
  const tabOrder: Tab[] = ["items", "summary", "edit"]
  const setTab = (next: Tab) => {
    setTabDirection(tabOrder.indexOf(next) >= tabOrder.indexOf(tab) ? "right" : "left")
    setTabState(next)
  }
  const [editing, setEditing] = useState<string | null>(null)
  const [sharing, setSharing] = useState(false)
  const [personId, setPersonId] = useState<string | null>(null)
  const [claimerId, setClaimerId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState("")
  const [addError, setAddError] = useState<string | null>(null)

  const myTotal = meId ? (split.people.find((p) => p.personId === meId)?.totalInCents ?? 0) : 0
  const selectedPerson = receipt.people.find((p) => p.id === personId)
  const editingExists = editing && (receipt.lineItems.some((i) => i.id === editing) || receipt.adjustments.some((a) => a.id === editing))

  const run = (...ops: Op[]): DispatchResult => {
    const result = dispatch(...ops)
    if (!result.ok) notify(result.error, "error")
    return result
  }

  const addPerson = (name: string): DispatchResult => dispatch({ type: "person.add", person: { id: generateId(), name } })

  // Who ticks go to: you by default, or whoever's name was tapped last (handy for the organiser).
  const claimer = receipt.people.find((p) => p.id === claimerId) ?? me ?? null
  const claimerIsMe = Boolean(claimer && claimer.id === meId)

  const toggleMine = (item: ReceiptLineItem, portions: number) => {
    if (!claimer) return
    run({ type: "item.claim", itemId: item.id, personId: claimer.id, portions })
  }

  // First tap on a name: tick for them. Tap them again: their details.
  const tapPerson = (id: string) => {
    if (claimer?.id === id) setPersonId(id)
    else setClaimerId(id)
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
    <MoneyProvider money={money}>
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

        <div className="paper-shadow mt-2 animate-receipt-in">
          <article className="paper torn-both relative">
            {/* Till header */}
            <header className="relative px-5 pb-5 pt-8 text-center">
              <h1 className="break-words text-[28px] font-bold uppercase leading-[1.1] tracking-[0.03em]">{title}</h1>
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

            {/* People: just names */}
            <section className="px-5 pb-4 pt-3" aria-label="People">
              <div className="flex flex-wrap items-center gap-x-2" aria-label="People on this bill">
                <span className="caps mr-1 text-[13px] text-subtle">Guests</span>
                {receipt.people.map((person) => (
                  <button
                    key={person.id}
                    type="button"
                    onClick={() => tapPerson(person.id)}
                    aria-pressed={claimer?.id === person.id}
                    className="inline-flex min-h-11 items-center gap-1"
                  >
                    <PersonTag
                      people={receipt.people}
                      personId={person.id}
                      className={cn(
                        "h-7 px-2 text-[15px] transition-[box-shadow,opacity]",
                        claimer?.id === person.id && receipt.people.length > 1 && "ring-2 ring-ink ring-offset-2 ring-offset-page"
                      )}
                    />
                    {person.id === meId && <Hand className="text-[19px]">(you)</Hand>}
                  </button>
                ))}
                {!locked &&
                  (adding ? (
                    <form
                      className="flex w-full items-center gap-2 pt-1"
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
                        className={cn(fieldClass, addError && "border-danger")}
                      />
                      <button type="submit" className="h-11 shrink-0 bg-ink px-4 text-[13px] font-semibold uppercase tracking-[0.08em] text-page">
                        Add
                      </button>
                    </form>
                  ) : (
                    <button type="button" aria-label="Add person" onClick={() => setAdding(true)} className="inline-flex min-h-11 items-center gap-1 text-[15px] text-subtle hover:text-ink">
                      <Plus className="h-4 w-4" /> Add
                    </button>
                  ))}
              </div>
              {receipt.people.length === 0 ? (
                <p className="text-[13px] text-subtle">Add the people who were there.</p>
              ) : (
                !locked &&
                (!claimer ? (
                  <p className="text-[13px] text-subtle">Tap a name, then tick what they had.</p>
                ) : (
                  !claimerIsMe && <p className="text-[13px] text-subtle">Tap {claimer.name} again for their details.</p>
                ))
              )}
              {addError && (
                <p role="alert" className="mt-1 text-sm text-danger-text">
                  {addError}
                </p>
              )}
            </section>

            {/* Tabs, stuck to the top while scrolling */}
            <nav className="paper sticky top-0 z-20">
              <div role="tablist" aria-label="Bill sections" className="flex gap-6 border-b-2 border-ink px-5">
                {tabs.map(([value, label]) => (
                  <button
                    key={value}
                    role="tab"
                    type="button"
                    aria-selected={tab === value}
                    onClick={() => setTab(value)}
                    className={cn(
                      "relative h-11 text-[13px] font-semibold uppercase tracking-[0.1em] transition-colors",
                      tab === value ? "text-ink" : "text-subtle hover:text-ink"
                    )}
                  >
                    {label}
                    {tab === value && (
                      <motion.span layoutId="tab-underline" aria-hidden className="absolute inset-x-0 -bottom-[2px] h-[3px] bg-ink" transition={{ type: "spring", stiffness: 520, damping: 40 }} />
                    )}
                  </button>
                ))}
              </div>
              {/* Ticking for someone else: always in view while you scroll, one tap to stop */}
              {tab === "items" && !locked && claimer && !claimerIsMe && (
                <div role="status" className="flex min-h-11 animate-in fade-in-0 slide-in-from-top-1 items-center gap-2 border-b border-ink/15 px-5 duration-150">
                  <span className="text-[13px] text-subtle">Ticking for</span>
                  <PersonTag people={receipt.people} personId={claimer.id} />
                  <span className="flex-1" />
                  <button type="button" onClick={() => setClaimerId(null)} className="h-11 text-[13px] font-semibold uppercase tracking-[0.08em] text-brand-text">
                    {me ? "Back to me" : "Done"}
                  </button>
                </div>
              )}
            </nav>

            <main
              role="tabpanel"
              key={tab}
              className={cn("animate-in fade-in-0 duration-200 ease-out", tabDirection === "right" ? "slide-in-from-right-4" : "slide-in-from-left-4")}
            >
              {tab === "items" && (
                <>
                  {locked && (
                    <p className="mx-5 mt-4 flex items-start gap-2 border-2 border-danger/50 px-3 py-2.5 text-sm text-danger-text">
                      <Lock className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>Splits are final. {isOwner ? "Reopen them from Summary to make changes." : "Ask the organiser if something needs changing."}</span>
                    </p>
                  )}
                  <ItemList
                    receipt={receipt}
                    split={split}
                    meId={claimer?.id ?? null}
                    claimerName={claimerIsMe ? undefined : claimer?.name}
                    onToggleMine={toggleMine}
                    onOpen={setEditing}
                  />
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
                  onShowUnclaimed={() => setTab("items")}
                  onCopySummary={copySummary}
                  onFinalise={finalise}
                />
              )}
              {tab === "edit" && isOwner && <EditItems receipt={receipt} dispatch={run} onDone={() => setTab("items")} />}
            </main>

            {/* Receipt footer */}
            <footer className="px-5 pb-10 pt-4 text-center">
              <Barcode value={receipt.id} />
              <p className="caps mt-4 text-[13px] font-semibold">Thank you · Come again</p>
            </footer>
          </article>
        </div>
      </div>

      {/* Your share: a torn-off stub, always in reach while claiming */}
      {showShareBar && me && (
        <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[460px] px-3">
          <div className="paper-shadow animate-stub-in">
            <button
              type="button"
              onClick={() => setTab("summary")}
              className="paper torn-top flex min-h-[84px] w-full items-center gap-3 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-4 text-left"
            >
              <span className="min-w-0 flex-1">
                <span className="caps block text-[13px] font-bold">Your share</span>
                <span className="block text-[13px] text-subtle">{split.isFullyAllocated ? "See who to pay" : "Total so far"}</span>
              </span>
              <span className="text-right">
                <span key={myTotal} className="block animate-ink-in text-2xl font-bold tabular-nums">{money.share(meId!, myTotal)}</span>
                {money.home && <span className="block text-[13px] text-subtle tabular-nums">{money.bill(myTotal)}</span>}
              </span>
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
    </MoneyProvider>
  )
}
