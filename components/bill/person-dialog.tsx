"use client"

import { useState } from "react"
import type { Person, Receipt } from "@/lib/types"
import type { Role } from "@/lib/split/ops"
import type { DispatchResult } from "@/lib/client/bill-sync"
import type { SplitResult } from "@/lib/split/engine"
import { formatCurrency } from "@/lib/money"
import { Button } from "@/components/ui/button"
import { PersonAvatar, Sheet, signatureClass } from "./primitives"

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
        <span className="flex items-center gap-3">
          <PersonAvatar people={receipt.people} personId={person.id} size="lg" /> {person.name}
        </span>
      }
      subtitle={claims === 0 ? "Hasn't claimed anything yet" : `${formatCurrency(total)} across ${claims} ${claims === 1 ? "line" : "lines"}`}
    >
      <form
        className="mt-6"
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim() && name.trim() !== person.name) run(onRename(name))
        }}
      >
        <label htmlFor="person-name" className="caps text-[13px] font-bold">
          Name
        </label>
        <div className="mt-2 flex items-end gap-3">
          <input
            id="person-name"
            value={name}
            maxLength={60}
            disabled={locked}
            onChange={(e) => {
              setName(e.target.value)
              setError(null)
            }}
            className={signatureClass}
          />
          <Button type="submit" variant="secondary" disabled={locked || !name.trim() || name.trim() === person.name}>
            Rename
          </Button>
        </div>
      </form>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger-text">
          {error}
        </p>
      )}

      <div className="mt-6 flex flex-col gap-2">
        {isMe ? (
          <Button variant="ghost" onClick={() => (onSetMe(null), onClose())}>
            I&apos;m not {person.name}
          </Button>
        ) : (
          <Button onClick={() => (onSetMe(person), onClose())}>
            This is me
          </Button>
        )}

        {role === "owner" && !locked &&
          (confirmRemove ? (
            <div className="rounded-xl bg-danger/10 p-4 text-[15px]">
              <p>
                Remove {person.name}?{" "}
                {claims > 0 ? `Their ${formatCurrency(total)} goes back to unclaimed.` : "They haven't claimed anything."}
              </p>
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(false)}>
                  Keep
                </Button>
                <Button size="sm" variant="destructive" onClick={() => run(onRemove())}>
                  Remove {person.name}
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="ghost" className="text-danger-text" onClick={() => setConfirmRemove(true)}>
              Remove from bill
            </Button>
          ))}
      </div>
    </Sheet>
  )
}
