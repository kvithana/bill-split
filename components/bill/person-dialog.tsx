"use client"

import { useState } from "react"
import type { Person, Receipt } from "@/lib/types"
import type { Role } from "@/lib/split/ops"
import type { DispatchResult } from "@/lib/client/bill-sync"
import type { SplitResult } from "@/lib/split/engine"
import { formatCurrency } from "@/lib/money"
import { Button } from "@/components/ui/button"
import { PersonAvatar, Sheet } from "./primitives"

/** Tap a person: rename them, make them "you", or (owner) remove them. */
export function PersonDialog({
  receipt,
  split,
  person,
  role,
  meId,
  onRename,
  onRemove,
  onSetMe,
  onClose,
}: {
  receipt: Receipt
  split: SplitResult
  person: Person
  role: Role
  meId: string | null
  onRename: (name: string) => DispatchResult
  onRemove: () => DispatchResult
  onSetMe: (person: Person | null) => void
  onClose: () => void
}) {
  const [name, setName] = useState(person.name)
  const [error, setError] = useState<string | null>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const locked = Boolean(receipt.isSettled)
  const isMe = person.id === meId
  const total = split.people.find((p) => p.personId === person.id)?.totalInCents ?? 0
  const claims = split.people.find((p) => p.personId === person.id)?.lines.length ?? 0

  const run = (result: DispatchResult) => {
    if (result.ok) onClose()
    else setError(result.error)
  }

  return (
    <Sheet
      title={
        <span className="flex items-center gap-2">
          <PersonAvatar people={receipt.people} personId={person.id} size="lg" /> {person.name}
        </span>
      }
      subtitle={`${formatCurrency(total)} · ${claims} ${claims === 1 ? "line" : "lines"}`}
    >
      <form
        className="mt-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim() && name.trim() !== person.name) run(onRename(name))
        }}
      >
        <label htmlFor="person-name" className="text-xs uppercase tracking-wide text-gray-500">
          Name
        </label>
        <div className="mt-1 flex gap-2">
          <input
            id="person-name"
            value={name}
            maxLength={60}
            disabled={locked}
            onChange={(e) => {
              setName(e.target.value)
              setError(null)
            }}
            className="h-10 min-w-0 flex-1 rounded-sm border border-gray-300 px-2 text-sm outline-none focus:ring-2 focus:ring-black/20"
          />
          <Button type="submit" variant="outline" disabled={locked || !name.trim() || name.trim() === person.name}>
            Rename
          </Button>
        </div>
      </form>
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-600">
          {error}
        </p>
      )}

      <div className="mt-4 flex flex-col gap-2">
        {isMe ? (
          <Button variant="ghost" onClick={() => (onSetMe(null), onClose())}>
            I&apos;m not {person.name}
          </Button>
        ) : (
          <Button variant="outline" onClick={() => (onSetMe(person), onClose())}>
            This is me
          </Button>
        )}

        {role === "owner" && !locked &&
          (confirmRemove ? (
            <div className="rounded-md bg-red-50 p-3 text-xs text-red-900">
              <p>
                Remove {person.name}?{" "}
                {claims > 0 ? `Their ${formatCurrency(total)} goes back to unclaimed.` : "They haven't claimed anything."}
              </p>
              <div className="mt-2 flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(false)}>
                  Keep
                </Button>
                <Button size="sm" variant="destructive" onClick={() => run(onRemove())}>
                  Remove
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="ghost" className="text-red-600 hover:text-red-700" onClick={() => setConfirmRemove(true)}>
              Remove from bill
            </Button>
          ))}
      </div>
    </Sheet>
  )
}
