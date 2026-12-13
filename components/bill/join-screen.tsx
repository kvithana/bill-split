"use client"

import { useState } from "react"
import { ArrowRight } from "lucide-react"
import type { Person, Receipt } from "@/lib/types"
import type { SplitResult } from "@/lib/split/engine"
import { formatCurrency } from "@/lib/money"
import { findPersonByName } from "@/lib/split/normalize"
import { Button } from "@/components/ui/button"
import { PersonAvatar } from "./primitives"

/**
 * "Who are you?" for someone opening a shared link. Picking an existing name or typing a
 * new one both get you straight to claiming. Typing a name that already exists offers to
 * continue as that person instead of erroring.
 */
export function JoinScreen({
  receipt,
  split,
  suggestedId,
  nameHint,
  onPick,
  onCreate,
  onSkip,
}: {
  receipt: Receipt
  split: SplitResult
  suggestedId?: string | null
  nameHint?: string
  onPick: (person: Person) => void
  onCreate: (name: string) => { ok: true } | { ok: false; error: string }
  onSkip?: () => void
}) {
  const suggested = receipt.people.find((p) => p.id === suggestedId)
  const [name, setName] = useState(suggested ? "" : (nameHint ?? ""))
  const [error, setError] = useState<string | null>(null)
  const existing = findPersonByName(receipt.people, name)
  const sorted = [...receipt.people].sort((a, b) => a.name.localeCompare(b.name))
  const totalFor = (id: string) => split.people.find((p) => p.personId === id)?.totalInCents ?? 0

  const submit = () => {
    const trimmed = name.trim()
    if (!trimmed) return
    if (existing) {
      onPick(existing)
      return
    }
    const result = onCreate(trimmed)
    if (!result.ok) setError(result.error)
  }

  return (
    <div className="font-mono">
      <div className="border-b border-dashed border-gray-300 pb-4 text-center">
        <div className="text-xs uppercase tracking-widest text-gray-500">You&apos;re invited to split</div>
        <h1 className="mt-1 text-lg font-bold uppercase">{receipt.metadata.businessName || "A bill"}</h1>
        {receipt.billName && <p className="text-sm">{receipt.billName}</p>}
        <p className="mt-1 text-xs text-gray-500">
          {formatCurrency(split.totalInCents)} · {receipt.lineItems.length} items
          {receipt.people.length > 0 && ` · ${receipt.people.length} joined`}
        </p>
      </div>

      {suggested && (
        <div className="mt-4">
          <Button className="h-auto w-full justify-between py-3" onClick={() => onPick(suggested)}>
            <span className="flex items-center gap-2">
              <PersonAvatar people={receipt.people} personId={suggested.id} />
              Continue as {suggested.name}
            </span>
            <ArrowRight className="h-4 w-4" />
          </Button>
          <p className="mt-2 text-center text-xs text-gray-500">Not {suggested.name}? Pick your name below.</p>
        </div>
      )}

      <form
        className="mt-5"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <label htmlFor="join-name" className="text-sm font-bold">
          {receipt.people.length > 0 ? "New here? Add your name" : "What's your name?"}
        </label>
        <div className="mt-2 flex gap-2">
          <input
            id="join-name"
            autoFocus={!suggested && receipt.people.length === 0}
            autoComplete="given-name"
            maxLength={60}
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setError(null)
            }}
            placeholder="Your name"
            className="h-11 min-w-0 flex-1 rounded-sm border border-gray-300 px-3 text-base outline-none focus:ring-2 focus:ring-black/20"
          />
          <Button type="submit" className="h-11" disabled={!name.trim()}>
            {existing ? `I'm ${existing.name}` : "Join"}
          </Button>
        </div>
        {existing && !error && <p className="mt-1 text-xs text-gray-500">{existing.name} is already on this bill — continue as them?</p>}
        {error && (
          <p role="alert" className="mt-1 text-xs text-red-600">
            {error}
          </p>
        )}
      </form>

      {sorted.length > 0 && (
        <div className="mt-6">
          <div className="text-[11px] uppercase tracking-wide text-gray-500">Already here? Tap your name</div>
          <ul className="mt-2 max-h-[40dvh] space-y-1 overflow-y-auto">
            {sorted.map((person) => (
              <li key={person.id}>
                <button
                  type="button"
                  onClick={() => onPick(person)}
                  className="flex w-full items-center gap-3 rounded-sm border border-gray-200 bg-white px-3 py-2.5 text-left hover:border-gray-400"
                >
                  <PersonAvatar people={receipt.people} personId={person.id} />
                  <span className="min-w-0 flex-1 truncate text-sm">{person.name}</span>
                  <span className="font-mono text-xs text-gray-500 tabular-nums">{formatCurrency(totalFor(person.id))}</span>
                  <ArrowRight className="h-4 w-4 text-gray-400" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {onSkip && (
        <button type="button" onClick={onSkip} className="mt-6 block w-full text-center text-xs text-gray-500 underline decoration-dotted underline-offset-2">
          Just looking
        </button>
      )}
    </div>
  )
}
