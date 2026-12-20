"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { motion } from "framer-motion"
import { ArrowLeft, Check, ChevronRight, CloudOff, ImageIcon, Loader2, Lock, Plus, Share2, Smartphone } from "lucide-react"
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
import { Barcode, fieldClass, Hand, PersonTag, Rule, Sheet, Stamp } from "./primitives"
import { ItemList } from "./item-list"
import { SummaryPanel } from "./summary-panel"
import { SplitEditor } from "./split-editor"
import { ShareSheet } from "./share-sheet"
import { Button } from "@/components/ui/button"
import { PersonDialog } from "./person-dialog"
import { EditItems } from "./edit-items"
import { LeaveLink, LeaveProvider, PrintedPaper } from "@/components/paper-motion"
import { useOnline } from "@/hooks/use-online"

export type ReadyBill = Extract<UseBill, { status: "ready" }>

export type Notify = (message: string, tone?: "error" | "info", undo?: () => void) => void

type Tab = "items" | "summary" | "edit"

function SyncStatus({ bill }: { bill: ReadyBill }) {
  const online = useOnline()
  const [icon, label] = bill.isShared && (bill.offline || !online)
    ? [<CloudOff key="i" className="h-3.5 w-3.5" />, bill.pendingCount > 0 ? `Offline · ${bill.pendingCount} to send` : "Offline"]
    : bill.receipt.isSettled
    ? [<Lock key="i" className="h-3.5 w-3.5" />, "Finalised"]
    : !bill.isShared
      ? [<Smartphone key="i" className="h-3.5 w-3.5" />, "Not shared"]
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

  const [tab, setTab] = useState<Tab>("items")
  // Unsaved edits: leaving the Edit tab asks first, and so does closing the page.
  const editDirty = useRef(false)
  const saveEdit = useRef<(() => boolean) | null>(null)
  const [pendingLeave, setPendingLeave] = useState<{ go: () => void } | null>(null)
  const onEditDirty = useCallback((dirty: boolean) => {
    editDirty.current = dirty
  }, [])
  const guardEdit = (go: () => void) => (editDirty.current ? setPendingLeave({ go }) : go())
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!editDirty.current) return
      event.preventDefault()
      event.returnValue = ""
    }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [])
  const [editing, setEditing] = useState<string | null>(null)
  const [sharing, setSharing] = useState(false)
  const [showPhoto, setShowPhoto] = useState(false)
  // The demo bill has a placeholder, not a photo
  const hasPhoto = Boolean(receipt.imageUrl) && !receipt.imageUrl.includes("placehold.co")
  const [personId, setPersonId] = useState<string | null>(null)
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
    <MoneyProvider money={money}>
    <div className={cn("min-h-dvh overflow-clip bg-counter", showShareBar ? "pb-[calc(96px+env(safe-area-inset-bottom))]" : "pb-10")}>
      <LeaveProvider>
      <div className="stack-base mx-auto max-w-[460px] px-3 pt-[max(0.5rem,env(safe-area-inset-top))]">
        {/* On the counter, above the receipt */}
        <div className="grid h-14 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
          <LeaveLink
            href="/"
            aria-label="All bills"
            onClick={(event) => {
              if (!editDirty.current) return
              event.preventDefault()
              const link = event.currentTarget
              setPendingLeave({ go: () => link.click() })
            }}
            className="paper flex h-11 w-11 items-center justify-center shadow-sm transition-transform active:translate-y-px">
            <ArrowLeft className="h-5 w-5" />
          </LeaveLink>
          <SyncStatus bill={bill} />
          {isOwner || receipt.shareKey ? (
            <button
              type="button"
              onClick={() => setSharing(true)}
              className="flex h-11 items-center gap-2 justify-self-end bg-ink px-4 text-[13px] font-semibold uppercase tracking-[0.08em] text-page shadow-sm transition-transform active:translate-y-px dark:bg-page dark:text-ink"
            >
              <Share2 className="h-4 w-4" />
              {bill.isShared ? "Invite" : "Share"}
            </button>
          ) : (
            <span />
          )}
        </div>

        <PrintedPaper className="mt-2">
          <article className="paper torn-both relative">
            {/* Till header */}
            <header className="relative px-5 pb-5 pt-8 text-center">
              <h1 className="break-words text-[28px] font-bold uppercase leading-[1.1] tracking-[0.03em]">{title}</h1>
              {receipt.metadata.businessName && receipt.billName && <p className="mt-1.5 text-[15px]">{receipt.billName}</p>}
              <p className="mt-1 text-sm uppercase text-subtle">
                {[dateText, `No. ${receipt.id.slice(0, 6)}`].filter(Boolean).join("  ·  ")}
              </p>
              {hasPhoto && (
                <button
                  type="button"
                  onClick={() => setShowPhoto(true)}
                  className="caps mt-1 inline-flex h-9 items-center gap-1.5 text-[13px] text-subtle underline decoration-dotted underline-offset-4 hover:text-ink"
                >
                  <ImageIcon className="h-3.5 w-3.5" /> Original receipt
                </button>
              )}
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
                  <button key={person.id} type="button" onClick={() => setPersonId(person.id)} className="inline-flex min-h-11 items-center gap-1">
                    <PersonTag people={receipt.people} personId={person.id} className="h-7 px-2 text-[15px]" />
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
                !me && <p className="text-[13px] text-subtle">Which one are you? Tap your name to claim with one tap.</p>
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
                    onClick={() => value !== tab && guardEdit(() => setTab(value))}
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
            </nav>

            <main
              role="tabpanel"
              key={tab}
              className="animate-print-panel"
            >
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
                  onShowUnclaimed={() => setTab("items")}
                  onCopySummary={copySummary}
                  onFinalise={finalise}
                />
              )}
              {tab === "edit" && isOwner && <EditItems
                  receipt={receipt}
                  dispatch={run}
                  notify={notify}
                  onDirtyChange={onEditDirty}
                  saveRef={saveEdit}
                  onDone={(saved) => {
                    setTab("items")
                    if (saved) notify("Changes saved")
                  }}
                />}
            </main>

            {/* Receipt footer */}
            <footer className="px-5 pb-10 pt-4 text-center">
              <Barcode value={receipt.id} />
              <p className="caps mt-4 text-[13px] font-semibold">Thank you · Come again</p>
            </footer>
          </article>
        </PrintedPaper>
      </div>
      </LeaveProvider>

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

      <Dialog open={Boolean(pendingLeave)} onOpenChange={(open) => !open && setPendingLeave(null)}>
        <DialogContent>
          <DialogTitle className="sr-only">Unsaved changes</DialogTitle>
          <Sheet title="Save your changes?" subtitle="You've edited this bill but haven't saved yet.">
            <div className="mt-6 flex flex-col gap-2">
              <Button
                onClick={() => {
                  const go = pendingLeave?.go
                  setPendingLeave(null)
                  if (saveEdit.current?.()) {
                    editDirty.current = false
                    go?.()
                  }
                }}
              >
                Save changes
              </Button>
              <Button
                variant="ghost"
                className="text-danger-text"
                onClick={() => {
                  const go = pendingLeave?.go
                  editDirty.current = false
                  setPendingLeave(null)
                  go?.()
                }}
              >
                Discard changes
              </Button>
              <Button variant="ghost" className="text-subtle" onClick={() => setPendingLeave(null)}>
                Keep editing
              </Button>
            </div>
          </Sheet>
        </DialogContent>
      </Dialog>

      <Dialog open={showPhoto} onOpenChange={setShowPhoto}>
        <DialogContent>
          <DialogTitle className="sr-only">Original receipt</DialogTitle>
          <Sheet title="Original receipt" subtitle={`Scanned ${new Date(receipt.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}`}>
            <a href={receipt.imageUrl} target="_blank" rel="noreferrer" className="mt-4 block bg-ink/5">
              <img src={receipt.imageUrl} alt="The receipt as photographed" className="mx-auto max-h-[68dvh] w-auto object-contain" />
            </a>
            <p className="mt-3 text-center text-[13px] text-subtle">Tap the photo to open it full size.</p>
          </Sheet>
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
              onRename={(name) => {
                const result = dispatch({ type: "person.rename", personId: selectedPerson.id, name })
                if (result.ok) notify(`Renamed to ${name.trim()}`)
                return result
              }}
              onRemove={() => {
                const result = dispatch({ type: "person.remove", personId: selectedPerson.id })
                if (result.ok) {
                  if (selectedPerson.id === meId) onSetMe(null)
                  notify(`Removed ${selectedPerson.name}`)
                }
                return result
              }}
              onSetMe={(person) => {
                onSetMe(person)
                notify(person ? `You're ${person.name} on this bill` : "You're not on this bill now")
              }}
              onClose={() => setPersonId(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
    </MoneyProvider>
  )
}
