"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { ArrowLeft, Cloud, CloudOff, Loader2, Lock, Plus, Share2, Smartphone, UserRound } from "lucide-react"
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
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { PersonAvatar } from "./primitives"
import { ItemList } from "./item-list"
import { SummaryPanel } from "./summary-panel"
import { SplitEditor } from "./split-editor"
import { ShareSheet } from "./share-sheet"
import { PersonDialog } from "./person-dialog"
import { EditItems } from "./edit-items"

export type ReadyBill = Extract<UseBill, { status: "ready" }>

type Tab = "items" | "summary" | "edit"

function SyncChip({ bill }: { bill: ReadyBill }) {
  if (bill.receipt.isSettled)
    return (
      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[10px] uppercase tracking-wide text-gray-500">
        <Lock className="h-3 w-3" /> Finalised
      </span>
    )
  if (!bill.isShared)
    return (
      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[10px] uppercase tracking-wide text-gray-500">
        <Smartphone className="h-3 w-3" /> Not shared yet
      </span>
    )
  if (bill.pendingCount > 0)
    return (
      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[10px] uppercase tracking-wide text-gray-500">
        <Loader2 className="h-3 w-3 animate-spin" /> Saving…
      </span>
    )
  return bill.isLive ? (
    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[10px] uppercase tracking-wide text-green-700">
      <span className="h-1.5 w-1.5 rounded-full bg-green-600" /> Live
    </span>
  ) : (
    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[10px] uppercase tracking-wide text-gray-500" title="Changes save, but other people's edits appear when you come back to the page.">
      {typeof navigator !== "undefined" && navigator.onLine === false ? <CloudOff className="h-3 w-3" /> : <Cloud className="h-3 w-3" />} Saved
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
  notify: (message: string, tone?: "error" | "info") => void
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

  const copySummary = async () => {
    const link = receipt.shareKey ? shareUrl(receipt.shareKey) : undefined
    try {
      await navigator.clipboard.writeText(summaryText(receipt, split, settlement, link))
      notify("Summary copied — paste it in the group chat.")
    } catch {
      notify("Couldn't copy to the clipboard.", "error")
    }
  }

  const title = receipt.metadata.businessName || receipt.billName || "Bill"
  const date = receipt.metadata.dateAsISOString ? new Date(receipt.metadata.dateAsISOString) : null

  return (
    <div className="mx-auto min-h-dvh max-w-md bg-white pb-24 font-mono shadow-sm">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-dashed border-gray-300 bg-white/95 px-3 pb-2 pt-3 backdrop-blur">
        <div className="flex items-center gap-2">
          <Link href="/" aria-label="All bills" className="-ml-1 flex h-9 w-9 items-center justify-center rounded-full text-gray-600 hover:bg-gray-100">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-bold uppercase leading-tight">{title}</h1>
            <div className="flex min-w-0 items-center gap-2 text-[11px] text-gray-500">
              {receipt.billName && receipt.metadata.businessName && <span className="min-w-0 truncate">{receipt.billName}</span>}
              {date && !Number.isNaN(date.getTime()) && <span className="shrink-0">{date.toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>}
              <SyncChip bill={bill} />
            </div>
          </div>
          {(isOwner || receipt.shareKey) && (
            <Button size="sm" variant={bill.isShared ? "outline" : "default"} onClick={() => setSharing(true)}>
              <Share2 className="h-4 w-4" /> {bill.isShared ? "Invite" : "Share"}
            </Button>
          )}
        </div>

        {/* Who am I */}
        <div className="mt-2">
          {me ? (
            <button
              type="button"
              onClick={() => setPersonId(me.id)}
              className="flex w-full items-center gap-2 rounded-md bg-gray-50 px-2 py-1.5 text-left text-sm"
              aria-label={`You're ${me.name}. Your share is ${formatCurrency(myTotal)}`}
            >
              <PersonAvatar people={receipt.people} personId={me.id} size="sm" />
              <span className="min-w-0 flex-1 truncate">
                You&apos;re <b>{me.name}</b>
              </span>
              <span className="font-bold tabular-nums">{formatCurrency(myTotal)}</span>
            </button>
          ) : (
            <p className="flex items-center gap-2 rounded-md bg-gray-50 px-2 py-1.5 text-xs text-gray-600">
              <UserRound className="h-4 w-4" />
              {receipt.people.length > 0 ? "Tap your name below to claim items with one tap." : "Add the people who were there."}
            </p>
          )}
        </div>

        {/* People */}
        <div className="-mx-3 mt-2 flex gap-1.5 overflow-x-auto px-3 pb-1" aria-label="People on this bill">
          {receipt.people.map((person) => {
            const total = split.people.find((p) => p.personId === person.id)?.totalInCents ?? 0
            return (
              <button
                key={person.id}
                type="button"
                onClick={() => setPersonId(person.id)}
                className={cn(
                  "flex shrink-0 items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5 text-xs",
                  person.id === meId ? "border-black" : "border-gray-200"
                )}
              >
                <PersonAvatar people={receipt.people} personId={person.id} size="sm" className="ring-0" />
                <span className="max-w-24 truncate">{person.name}</span>
                <span className="tabular-nums text-gray-500">{formatCurrency(total)}</span>
              </button>
            )
          })}
          {!locked &&
            (adding ? (
              <form
                className="flex shrink-0 items-center gap-1"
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
                  onChange={(e) => (setNewName(e.target.value), setAddError(null))}
                  onBlur={() => !newName.trim() && setAdding(false)}
                  placeholder="Name"
                  className={cn("h-7 w-28 rounded-full border px-2.5 text-xs outline-none", addError ? "border-red-400" : "border-gray-300")}
                />
                <Button type="submit" size="sm" className="h-7 rounded-full px-2.5 text-xs">
                  Add
                </Button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="flex shrink-0 items-center gap-1 rounded-full border border-dashed border-gray-300 px-2.5 py-1 text-xs text-gray-600 hover:border-gray-500"
              >
                <Plus className="h-3.5 w-3.5" /> Add person
              </button>
            ))}
        </div>
        {addError && (
          <p role="alert" className="text-[11px] text-red-600">
            {addError}
          </p>
        )}

        {/* Tabs */}
        <div role="tablist" aria-label="Bill sections" className="mt-2 flex rounded-md bg-gray-100 p-1">
          {(
            [
              ["items", "Items"],
              ["summary", split.isFullyAllocated ? "Summary" : `Summary · ${formatCurrency(split.unallocated.totalInCents)} left`],
              ...(isOwner ? [["edit", "Edit"] as const] : []),
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              role="tab"
              type="button"
              aria-selected={tab === value}
              onClick={() => setTab(value)}
              className={cn("flex-1 rounded px-2 py-1.5 text-xs font-medium transition", tab === value ? "bg-white text-black shadow-sm" : "text-gray-500")}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <main role="tabpanel">
        {tab === "items" && (
          <>
            {locked && (
              <p className="mx-3 mt-3 flex items-center gap-2 rounded-md bg-gray-100 px-3 py-2 text-xs text-gray-600">
                <Lock className="h-3.5 w-3.5" /> Splits are final. {isOwner ? "Reopen them from the Summary tab." : "Ask the organiser to reopen them."}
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
          />
        )}
        {tab === "edit" && isOwner && <EditItems receipt={receipt} dispatch={run} onDone={() => setTab("items")} />}
      </main>

      {/* Sticky footer: what I owe, at a glance */}
      {me && tab === "items" && (
        <div className="fixed inset-x-0 bottom-0 z-20 mx-auto max-w-md border-t border-dashed border-gray-300 bg-white/95 px-3 py-2 backdrop-blur">
          <button type="button" onClick={() => setTab("summary")} className="flex w-full items-center justify-between text-sm">
            <span className="text-gray-600">
              Your share{!split.isFullyAllocated && <span className="text-amber-700"> · so far</span>}
            </span>
            <span className="text-lg font-bold tabular-nums">{formatCurrency(myTotal)}</span>
          </button>
        </div>
      )}

      <Dialog open={Boolean(editingExists)} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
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
        <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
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
        <DialogContent className="max-w-sm">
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
