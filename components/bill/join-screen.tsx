"use client"

import { useState } from "react"
import { ArrowRight } from "lucide-react"
import type { Person, Receipt } from "@/lib/types"
import type { SplitResult } from "@/lib/split/engine"
import { makeMoney } from "@/lib/currency"
import { findPersonByName } from "@/lib/split/normalize"
import { Button } from "@/components/ui/button"
import { PersonTag, Rule, signatureClass } from "./primitives"
import { cn } from "@/lib/utils"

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
  const remembered = nameHint ? findPersonByName(receipt.people, nameHint) : undefined
  const suggested = receipt.people.find((p) => p.id === suggestedId) ?? remembered
  const [name, setName] = useState(suggested ? "" : (nameHint ?? ""))
  const [error, setError] = useState<string | null>(null)
  const existing = findPersonByName(receipt.people, name)
  const sorted = [...receipt.people].sort((a, b) => a.name.localeCompare(b.name))
  const totalFor = (id: string) => split.people.find((p) => p.personId === id)?.totalInCents ?? 0
  const money = makeMoney(receipt, split)
  const venue = receipt.metadata.businessName || receipt.billName || "A bill"
  const payer = receipt.people.find((p) => p.id === receipt.metadata.paidBy)
  const hasPeople = sorted.length > 0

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
    <div className="min-h-dvh bg-counter px-3 pb-12 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <div className="paper-shadow mx-auto max-w-[460px] animate-receipt-in">
        <div className="paper torn-both">
          <header className="px-5 pb-5 pt-9 text-center">
            <p className="caps text-[13px] text-subtle">You&apos;re invited to split</p>
            <h1 className="mt-2 break-words text-[30px] font-bold uppercase leading-[1.1] tracking-[0.03em]">{venue}</h1>
            {receipt.billName && receipt.metadata.businessName && <p className="mt-1.5 text-[15px]">{receipt.billName}</p>}
          </header>
          <Rule className="mx-5" />
          <dl className="space-y-1 px-5 py-4 text-[15px]">
            {payer && (
              <div className="flex items-center">
                <dt className="caps text-[13px] font-semibold">Paid by</dt>
                <span className="leader" aria-hidden />
                <dd>
                  <PersonTag people={receipt.people} personId={payer.id} />
                </dd>
              </div>
            )}
            <div className="flex items-baseline pt-1">
              <dt className="text-lg font-bold uppercase tracking-[0.06em]">Total</dt>
              <span className="leader" aria-hidden />
              <dd className="text-xl font-bold tabular-nums">{money.bill(split.totalInCents)}</dd>
            </div>
          </dl>
          <Rule double className="mx-5" />

          <ol className="space-y-1 px-5 pt-5 text-[15px]" aria-label="How it works">
            {["Find your name", "Tick what you had", payer ? `Pay ${payer.name} back` : "See what you owe"].map((step, i) => (
              <li key={step} className="flex gap-3">
                <span className="w-4 shrink-0 font-bold tabular-nums">{i + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>

          <main className="px-5 pb-10 pt-6">
            {suggested && (
              <div className="mb-8">
                <Button size="lg" className="h-14 w-full justify-between" onClick={() => onPick(suggested)}>
                  <span className="truncate">Continue as {suggested.name}</span>
                  <ArrowRight />
                </Button>
                <p className="mt-2 text-center text-[13px] text-subtle">Not {suggested.name}? Pick your name below.</p>
              </div>
            )}

            {hasPeople && (
              <section className="mb-9">
                <h2 className="caps text-[13px] font-bold">Tap your name</h2>
                <ul className="mt-1">
                  {sorted.map((person) => {
                    const total = totalFor(person.id)
                    return (
                      <li key={person.id}>
                        <button type="button" onClick={() => onPick(person)} className="group flex min-h-[56px] w-full items-center gap-3 py-2 text-left">
                          <PersonTag people={receipt.people} personId={person.id} className="h-8 px-2.5 text-[15px] transition-transform group-active:scale-95" />
                          <span className="leader" aria-hidden />
                          <span className={cn("text-[15px] tabular-nums", total === 0 && "text-subtle")}>{total === 0 ? "nothing yet" : money.share(person.id, total)}</span>
                          <ArrowRight className="h-4 w-4 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5" />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </section>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault()
                submit()
              }}
            >
              <label htmlFor="join-name" className="caps text-[13px] font-bold">
                {hasPeople ? "Not on the list? Add your name" : "What's your name?"}
              </label>
              <div className="mt-2 flex items-end gap-3">
                <input
                  id="join-name"
                  autoFocus={!suggested && !hasPeople}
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
                  placeholder="Sign here"
                  className={signatureClass}
                />
                <Button type="submit" disabled={!name.trim()}>
                  {existing ? `I'm ${existing.name}` : "Join"}
                </Button>
              </div>
              {existing && !error && (
                <p id="join-existing" className="mt-2 text-[13px] text-subtle">
                  {existing.name} is already on this bill. Continue as them?
                </p>
              )}
              {error && (
                <p id="join-error" role="alert" className="mt-2 text-sm font-semibold text-danger-text">
                  {error}
                </p>
              )}
            </form>

            {onSkip && (
              <Button variant="ghost" className="mt-8 w-full text-subtle" onClick={onSkip}>
                Just looking
              </Button>
            )}
            <p className="mt-6 text-center text-[13px] text-subtle">No app or sign-up. Everyone sees the same bill, live.</p>
          </main>
        </div>
      </div>
    </div>
  )
}
