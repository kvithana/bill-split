"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { AlertCircle, Loader2 } from "lucide-react"
import type { Person } from "@/lib/types"
import { useBill, type BillSource } from "@/hooks/use-bill"
import { toast } from "@/hooks/use-toast"
import { computeSplit } from "@/lib/split/engine"
import { generateId } from "@/lib/id"
import { getIdentity, getNameHint, setIdentity } from "@/lib/client/identity"
import { EmptyState } from "@/components/empty-state"
import { Button } from "@/components/ui/button"
import { BillScreen, type Notify } from "./bill-screen"
import { ToastAction } from "@/components/ui/toast"
import { JoinScreen } from "./join-screen"

/**
 * Loads a bill and works out who "you" are on it. Guests opening a link are asked once
 * (or not at all with a personal `?as=` link); the answer is remembered on this device.
 */
export function BillPage({ source, invitedAs }: { source: BillSource; invitedAs?: string | null }) {
  const notify = useCallback<Notify>((message, tone = "info", undo) => {
    const t = toast({
      title: message,
      variant: tone === "error" ? "destructive" : "default",
      action: undo ? (
        <ToastAction altText="Undo" onClick={() => (undo(), t.dismiss())}>
          Undo
        </ToastAction>
      ) : undefined,
    })
  }, [])
  const bill = useBill(source, { onError: (message) => notify(message, "error") })

  const receiptId = bill.status === "ready" ? bill.receipt.id : null
  const [meId, setMeId] = useState<string | null>(null)
  const [identityLoaded, setIdentityLoaded] = useState(false)
  const [justLooking, setJustLooking] = useState(false)

  useEffect(() => {
    if (!receiptId) return
    setMeId(getIdentity(receiptId))
    setIdentityLoaded(true)
  }, [receiptId])

  const setMe = useCallback(
    (person: Person | null) => {
      if (!receiptId) return
      setIdentity(receiptId, person)
      setMeId(person?.id ?? null)
      if (person) setJustLooking(false)
    },
    [receiptId]
  )

  const people = bill.status === "ready" ? bill.receipt.people : []
  // If you were removed from the bill, you're nobody again.
  const me = people.find((p) => p.id === meId) ?? null

  const split = useMemo(() => (bill.status === "ready" ? computeSplit(bill.receipt) : null), [bill])

  if (bill.status === "loading") return <BillLoading />

  if (bill.status === "missing") {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-counter px-6 text-center">
        <EmptyState
          icon={<AlertCircle className="h-10 w-10 text-brand-text" />}
          title="Bill not found"
          description={bill.message}
        />
        <Button asChild variant="secondary">
          <Link href="/">Back to my bills</Link>
        </Button>
      </div>
    )
  }

  if (!identityLoaded || !split) return null

  const needsJoin = bill.role === "guest" && !me && !justLooking
  if (needsJoin) {
    return (
      <JoinScreen
        receipt={bill.receipt}
        split={split}
        suggestedId={invitedAs}
        nameHint={getNameHint()}
        onPick={setMe}
        onCreate={(name) => {
          const person = { id: generateId(), name: name.trim() }
          const result = bill.dispatch({ type: "person.add", person })
          if (!result.ok) return { ok: false, error: result.error }
          setMe(person)
          return { ok: true }
        }}
        onSkip={() => setJustLooking(true)}
      />
    )
  }

  return <BillScreen bill={bill} me={me} onSetMe={setMe} notify={notify} />
}

/** While a bill loads: a slip with one line printing. */
export function BillLoading() {
  return (
    <div className="min-h-dvh bg-counter px-3 pt-20" aria-busy>
      <div className="paper-shadow mx-auto max-w-[460px] animate-print-in">
        <div className="paper torn-both flex flex-col items-center gap-4 px-5 py-14">
          <div className="h-3 w-48 animate-print-line bg-[repeating-linear-gradient(90deg,rgb(var(--ink))_0_5px,transparent_5px_7px)]" />
          <p className="caps flex items-center gap-2 text-[13px] font-semibold">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading bill…
          </p>
        </div>
      </div>
    </div>
  )
}
