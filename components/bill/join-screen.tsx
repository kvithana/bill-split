"use client"

import { useState } from "react"
import { ArrowRight } from "lucide-react"
import type { Person, Receipt } from "@/lib/types"
import type { SplitResult } from "@/lib/split/engine"
import { formatCurrency } from "@/lib/money"
import { findPersonByName } from "@/lib/split/normalize"
import { Button } from "@/components/ui/button"
import { fieldClass, PersonAvatar } from "./primitives"

/**
 * "Who are you?" for someone opening a shared link: one question on one screen. Picking a
 * name or typing a new one both go straight to claiming. Typing a name that's already on
 * the bill offers to continue as that person instead of failing.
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
  const venue = receipt.metadata.businessName || receipt.billName || "A bill"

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
    <div className="min-h-dvh bg-page">
      <header className="bg-brand-strip text-white">
        <div className="mx-auto max-w-xl px-4 pb-8 pt-[max(2.5rem,env(safe-area-inset-top))]">
          <p className="text-[15px] text-white/85">You&apos;re invited to split</p>
          <h1 className="mt-1 font-display text-[40px] font-semibold leading-[1.05]">{venue}</h1>
          {receipt.billName && receipt.metadata.businessName && <p className="mt-2 text-base text-white/85">{receipt.billName}</p>}
          <dl className="mt-6 grid grid-cols-3 gap-4">
            {[
              ["Total", formatCurrency(split.totalInCents)],
              ["Items", String(receipt.lineItems.length)],
              ["Joined", String(receipt.people.length)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-sm text-white/75">{label}</dt>
                <dd className="font-display text-2xl font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 pb-12 pt-6">
        {suggested && (
          <div className="mb-8">
            <Button size="lg" className="h-14 w-full justify-between text-base" onClick={() => onPick(suggested)}>
              <span className="flex items-center gap-3">
                <PersonAvatar people={receipt.people} personId={suggested.id} size="sm" />
                Continue as {suggested.name}
              </span>
              <ArrowRight />
            </Button>
            <p className="mt-2 text-center text-[15px] text-subtle">Not {suggested.name}? Choose your name below.</p>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <label htmlFor="join-name" className="font-display text-[22px] font-semibold leading-tight">
            {receipt.people.length > 0 ? "New here? Add your name" : "What's your name?"}
          </label>
          <p className="mt-1 text-[15px] text-subtle">So everyone can see what you had.</p>
          <div className="mt-3 flex gap-2">
            <input
              id="join-name"
              autoFocus={!suggested && receipt.people.length === 0}
              autoComplete="given-name"
              enterKeyHint="go"
              maxLength={60}
              value={name}
              aria-invalid={Boolean(error) || undefined}
              aria-describedby={error ? "join-error" : existing ? "join-existing" : undefined}
              onChange={(e) => {
                setName(e.target.value)
                setError(null)
              }}
              placeholder="Your name"
              className={fieldClass}
            />
            <Button type="submit" disabled={!name.trim()}>
              {existing ? `I'm ${existing.name}` : "Join"}
            </Button>
          </div>
          {existing && !error && (
            <p id="join-existing" className="mt-2 text-[15px] text-subtle">
              {existing.name} is already on this bill. Continue as them?
            </p>
          )}
          {error && (
            <p id="join-error" role="alert" className="mt-2 text-[15px] font-medium text-danger-text">
              {error}
            </p>
          )}
        </form>

        {sorted.length > 0 && (
          <section className="mt-10">
            <h2 className="font-display text-lg font-semibold">Already here? Tap your name</h2>
            <ul className="mt-2 divide-y divide-line border-y border-line">
              {sorted.map((person) => (
                <li key={person.id}>
                  <button type="button" onClick={() => onPick(person)} className="flex min-h-[60px] w-full items-center gap-3 py-2 text-left active:bg-ink/5">
                    <PersonAvatar people={receipt.people} personId={person.id} />
                    <span className="min-w-0 flex-1 truncate text-base">{person.name}</span>
                    <span className="text-[15px] text-subtle tabular-nums">{formatCurrency(totalFor(person.id))}</span>
                    <ArrowRight className="h-5 w-5 text-subtle" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {onSkip && (
          <Button variant="ghost" className="mt-8 w-full text-subtle" onClick={onSkip}>
            Just looking
          </Button>
        )}
      </main>
    </div>
  )
}
