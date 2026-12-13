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
import { fieldClass, PersonAvatar } from "./primitives"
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
          ? [<span key="i" className="h-2 w-2 rounded-full bg-white" />, "Live"]
          : [<Check key="i" className="h-3.5 w-3.5" />, "Saved"]
  return (
    <span className="inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-white/15 px-2.5 text-sm">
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
  const meta = [
    receipt.metadata.businessName && receipt.billName ? receipt.billName : null,
    date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) : null,
  ].filter(Boolean)

  const tabs: [Tab, string][] = [["items", "Items"], ["summary", "Summary"], ...(isOwner ? ([["edit", "Edit"]] as [Tab, string][]) : [])]
  const showShareBar = Boolean(me) && tab === "items"

  return (
    <div className={cn("min-h-dvh bg-page", showShareBar && "pb-[calc(84px+env(safe-area-inset-bottom))]")}>
      {/* Title strip */}
      <header className="bg-brand-strip text-white">
        <div className="mx-auto max-w-2xl px-2 pb-5 pt-[max(0.5rem,env(safe-area-inset-top))]">
          <div className="flex items-center justify-between">
            <Link href="/" aria-label="All bills" className="flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-white/10">
              <ArrowLeft className="h-5 w-5" />
            </Link>
            {(isOwner || receipt.shareKey) && (
              <button
                type="button"
                onClick={() => setSharing(true)}
                className="mr-2 inline-flex h-11 items-center gap-2 rounded-full bg-white px-4 text-[15px] font-medium text-[#1240e0] transition-colors hover:bg-white/90"
              >
                <Share2 className="h-[18px] w-[18px]" />
                {bill.isShared ? "Invite" : "Share"}
              </button>
            )}
          </div>
          <div className="mt-2 px-2">
            <h1 className="font-display text-[32px] font-semibold leading-[1.05]">{title}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-[15px] text-white/85">
              {meta.length > 0 && <span className="min-w-0">{meta.join(" · ")}</span>}
              <SyncStatus bill={bill} />
            </div>
          </div>
        </div>
      </header>

      {/* Key figures and people */}
      <section className="bg-zone" aria-label="Bill overview">
        <div className="mx-auto max-w-2xl px-4 py-5">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-sm text-subtle">Bill total</div>
              <div className="font-display text-[28px] font-semibold leading-tight tabular-nums">{formatCurrency(split.totalInCents)}</div>
            </div>
            <div>
              <div className="text-sm text-subtle">Left to claim</div>
              {split.isFullyAllocated ? (
                <div className="flex items-center gap-1.5 font-display text-[28px] font-semibold leading-tight text-brand-text">
                  <Check className="h-6 w-6" strokeWidth={3} /> None
                </div>
              ) : (
                <div className="font-display text-[28px] font-semibold leading-tight text-brand-text tabular-nums">{formatCurrency(split.unallocated.totalInCents)}</div>
              )}
            </div>
          </div>
          <div
            className="mt-3 h-2 overflow-hidden rounded-full bg-page"
            role="progressbar"
            aria-label="Claimed so far"
            aria-valuenow={Math.round(claimedRatio * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="h-full rounded-full bg-brand transition-[width] duration-300" style={{ width: `${claimedRatio * 100}%` }} />
          </div>

          <div className="mt-5">
            <div className="text-sm text-subtle">
              {receipt.people.length === 0 ? "Add the people who were there." : me ? "People" : "Which one are you? Tap your name to claim with one tap."}
            </div>
            <div className="mt-2 flex flex-wrap gap-2" aria-label="People on this bill">
              {receipt.people.map((person) => (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => setPersonId(person.id)}
                  className={cn(
                    "flex h-11 max-w-full items-center gap-2 rounded-full border bg-page pl-1 pr-4 text-[15px] transition-colors",
                    person.id === meId ? "border-brand ring-1 ring-brand" : "border-line hover:border-subtle/50"
                  )}
                >
                  <PersonAvatar people={receipt.people} personId={person.id} size="sm" className="h-9 w-9" />
                  <span className="truncate">{person.name}</span>
                  {person.id === meId && <span className="text-subtle">(you)</span>}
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
                      className={cn(fieldClass, "w-40 rounded-full", addError && "border-danger")}
                    />
                    <button type="submit" className="h-11 rounded-full bg-brand px-4 text-[15px] font-medium text-white">
                      Add
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAdding(true)}
                    className="flex h-11 items-center gap-1.5 rounded-full bg-page px-4 text-[15px] font-medium text-brand-text transition-colors hover:bg-page/70"
                  >
                    <Plus className="h-[18px] w-[18px]" /> Add person
                  </button>
                ))}
            </div>
            {addError && (
              <p role="alert" className="mt-2 text-sm text-danger-text">
                {addError}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Tabs */}
      <nav className="sticky top-0 z-20 border-b border-line bg-page/95 backdrop-blur">
        <div className="mx-auto max-w-2xl px-4 py-2">
          <div role="tablist" aria-label="Bill sections" className="flex gap-1 rounded-xl bg-zone p-1">
            {tabs.map(([value, label]) => (
              <button
                key={value}
                role="tab"
                type="button"
                aria-selected={tab === value}
                onClick={() => setTab(value)}
                className={cn("h-10 flex-1 rounded-lg text-[15px] font-medium transition-colors", tab === value ? "bg-page text-ink shadow-sm" : "text-subtle hover:text-ink")}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </nav>

      <main role="tabpanel" className="mx-auto max-w-2xl">
        {tab === "items" && (
          <>
            {locked && (
              <p className="mx-4 mt-4 flex items-start gap-2 rounded-xl bg-zone px-4 py-3 text-[15px]">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-brand-text" />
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

      {/* Your share, always in reach while claiming */}
      {showShareBar && me && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-page/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
          <button type="button" onClick={() => setTab("summary")} className="mx-auto flex min-h-[72px] w-full max-w-2xl items-center gap-3 px-4 text-left">
            <PersonAvatar people={receipt.people} personId={me.id} />
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-medium">Your share</span>
              <span className="block truncate text-sm text-subtle">
                {split.isFullyAllocated ? "Everything's claimed. See who to pay" : `Total so far · ${formatCurrency(split.unallocated.totalInCents)} unclaimed`}
              </span>
            </span>
            <span className="font-display text-2xl font-semibold tabular-nums">{formatCurrency(myTotal)}</span>
            <ChevronRight className="h-5 w-5 shrink-0 text-subtle" />
          </button>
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
