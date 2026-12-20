"use client"

import { useState, type ReactNode } from "react"
import { ArrowRight, Plus } from "lucide-react"
import type { Person, Receipt } from "@/lib/types"
import type { SplitResult } from "@/lib/split/engine"
import { makeMoney } from "@/lib/currency"
import { findPersonByName } from "@/lib/split/normalize"
import { Button } from "@/components/ui/button"
import { PersonTag, Rule, signatureClass } from "./primitives"
import { cn } from "@/lib/utils"
import { LeaveProvider, PrintedPaper, useLeave } from "@/components/paper-motion"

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
  const sorted = [...receipt.people].sort((a, b) => a.name.localeCompare(b.name))
  const hasPeople = sorted.length > 0
  // The name field shows straight away only when there's nobody to pick, or this device has a name the bill doesn't.
  const [adding, setAdding] = useState(!hasPeople || Boolean(nameHint && !remembered && !suggested))
  const [name, setName] = useState(suggested ? "" : (nameHint ?? ""))
  const [error, setError] = useState<string | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const existing = findPersonByName(receipt.people, name)
  const money = makeMoney(receipt, split)
  const payer = receipt.people.find((p) => p.id === receipt.metadata.paidBy)
  const named = receipt.metadata.businessName || receipt.billName
  const title = named || (payer ? `${payer.name}'s bill` : "The bill")
  const date = receipt.metadata.dateAsISOString ? new Date(receipt.metadata.dateAsISOString) : null
  const dateText = date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) : null
  const itemCount = receipt.lineItems.length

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
    <LeaveProvider>
      <JoinSlip>
        <header className="px-5 pb-5 pt-9 text-center">
          <p className="caps text-[13px] text-subtle">{payer && named ? `${payer.name} paid for` : "You're invited to split"}</p>
          <h1 className="mt-2 break-words text-[30px] font-bold uppercase leading-[1.1] tracking-[0.03em]">{title}</h1>
          {receipt.billName && receipt.metadata.businessName && <p className="mt-1.5 text-[15px]">{receipt.billName}</p>}
          <p className="mt-2 text-sm uppercase text-subtle tabular-nums">
            {[dateText, itemCount > 0 && `${itemCount} ${itemCount === 1 ? "item" : "items"}`, money.bill(split.totalInCents)].filter(Boolean).join("  ·  ")}
          </p>
        </header>
        <Rule className="mx-5" />

        <main className="px-5 pb-10 pt-7">
          {suggested && (
            <Picker onPick={() => onPick(suggested)}>
              {(pick) => (
                <div className="mb-8">
                  <Button size="lg" className="h-14 w-full justify-between" onClick={pick}>
                    <span className="truncate">Continue as {suggested.name}</span>
                    <ArrowRight />
                  </Button>
                </div>
              )}
            </Picker>
          )}

          {hasPeople && (
            <section aria-labelledby="join-question">
              <h2 id="join-question" className="text-[22px] font-bold leading-tight">
                {suggested ? `Not ${suggested.name}?` : "Which one are you?"}
              </h2>
              <p className="mt-1 text-[15px] text-subtle">Tap your name, then tick what you had.</p>
              <ul className="mt-5 flex flex-wrap gap-2.5">
                {sorted.map((person) => (
                  <li key={person.id}>
                    <Picker onPick={() => onPick(person)}>
                      {(pick) => (
                        <button
                          type="button"
                          onClick={() => {
                            setPicked(person.id)
                            pick()
                          }}
                          className={cn(
                            "block transition-[opacity,transform] duration-200 active:scale-95",
                            picked && picked !== person.id && "opacity-25",
                            picked === person.id && "scale-110"
                          )}
                        >
                          <PersonTag people={receipt.people} personId={person.id} className="h-11 px-3.5 text-[17px]" />
                        </button>
                      )}
                    </Picker>
                  </li>
                ))}
                {!adding && (
                  <li>
                    <button
                      type="button"
                      onClick={() => setAdding(true)}
                      className="flex h-11 items-center gap-1.5 border-2 border-dashed border-ink/35 px-3.5 text-[15px] text-subtle transition-colors hover:border-ink hover:text-ink"
                    >
                      <Plus className="h-4 w-4" /> Not on the list
                    </button>
                  </li>
                )}
              </ul>
            </section>
          )}

          {adding && (
            <form
              className={cn(hasPeople && "mt-8 animate-print-panel")}
              onSubmit={(e) => {
                e.preventDefault()
                submit()
              }}
            >
              <label htmlFor="join-name" className="caps text-[13px] font-bold">
                {hasPeople ? "Your name" : "What's your name?"}
              </label>
              <div className="mt-2 flex items-end gap-3">
                <input
                  id="join-name"
                  autoFocus={hasPeople}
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
          )}

          {onSkip && (
            <div className="mt-10 text-center">
              <button type="button" onClick={onSkip} className="h-11 text-[15px] text-subtle underline underline-offset-4">
                Just looking
              </button>
            </div>
          )}
        </main>
      </JoinSlip>
    </LeaveProvider>
  )
}

function JoinSlip({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh overflow-clip bg-counter px-3 pb-12 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <PrintedPaper className="mx-auto max-w-[460px]">
        <div className="paper torn-both">{children}</div>
      </PrintedPaper>
    </div>
  )
}

/** Picking a name lets the slip drop away before the bill prints. */
function Picker({ onPick, children }: { onPick: () => void; children: (pick: () => void) => ReactNode }) {
  const leave = useLeave()
  return <>{children(() => leave(onPick))}</>
}
