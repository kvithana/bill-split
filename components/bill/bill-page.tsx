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
import { BillScreen } from "./bill-screen"
import { JoinScreen } from "./join-screen"

/**
 * Loads a bill and works out who "you" are on it. Guests opening a link are asked once
 * (or not at all with a personal `?as=` link); the answer is remembered on this device.
 */
export function BillPage({ source, invitedAs }: { source: BillSource; invitedAs?: string | null }) {
  const notify = useCallback((message: string, tone: "error" | "info" = "info") => {
    toast({ title: message, variant: tone === "error" ? "destructive" : "default" })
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

  if (bill.status === "loading") {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <EmptyState icon={<Loader2 className="h-12 w-12 animate-spin text-gray-400" />} title="Loading bill…" delay={0.3} />
      </div>
    )
  }

  if (bill.status === "missing") {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6">
        <EmptyState icon={<AlertCircle className="h-12 w-12 text-gray-400" />} title="Bill not found" description={bill.message} />
        <Button asChild variant="outline">
          <Link href="/">Back to my bills</Link>
        </Button>
      </div>
    )
  }

  if (!identityLoaded || !split) return null

  const needsJoin = bill.role === "guest" && !me && !justLooking
  if (needsJoin) {
    return (
      <div className="mx-auto min-h-dvh max-w-md bg-white px-4 py-8 shadow-sm">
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
      </div>
    )
  }

  return <BillScreen bill={bill} me={me} onSetMe={setMe} notify={notify} />
}
