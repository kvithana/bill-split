"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { AnimatePresence } from "framer-motion"
import { useRouter } from "next/navigation"
import type { Receipt } from "@/lib/types"
import { useReceiptStore, useStoreHydrated } from "@/data/state"
import { getDeviceId } from "@/lib/device-id"
import Summary from "./summary"
import { Hand } from "./bill/primitives"

/** Where a bill opens: bills you started open by id; bills you joined open by their link. */
export function billHref(receipt: Receipt, deviceId: string | undefined): string {
  const isGuestCopy = receipt.isShared && receipt.shareKey && (!receipt.ownerId || receipt.ownerId !== deviceId)
  return isGuestCopy ? `/s/${receipt.shareKey}` : `/view?id=${encodeURIComponent(receipt.id)}`
}

export function ReceiptListLoader() {
  const router = useRouter()
  const hydrated = useStoreHydrated()
  const receipts = useReceiptStore((state) => state.receipts)
  const removeReceipt = useReceiptStore((state) => state.removeReceipt)
  const [deviceId, setDeviceId] = useState<string>()
  useEffect(() => setDeviceId(getDeviceId()), [])

  const sorted = useMemo(() => Object.values(receipts).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [receipts])

  if (!hydrated) return null

  if (sorted.length === 0) {
    return (
      <section className="paper-shadow">
        <div className="paper torn-both px-6 py-9 text-center">
          <h2 className="font-display text-lg font-bold">No bills yet</h2>
          <p className="mt-2 text-sm text-subtle">Take a photo of a receipt and we&apos;ll pull out the items. Or see how it works with a demo bill.</p>
          <Link href="/create" className="mt-4 inline-flex h-11 items-center">
            <Hand className="text-[24px] underline decoration-2 underline-offset-4">Start a bill →</Hand>
          </Link>
        </div>
      </section>
    )
  }

  return (
    <section aria-label="Your bills">
      <div className="flex items-baseline justify-between px-1 pb-3">
        <h2 className="caps text-[13px] font-bold text-counter-ink">Your bills</h2>
        <span className="text-[13px] text-counter-ink">Swipe left to remove</span>
      </div>
      <ul className="space-y-3">
        <AnimatePresence initial={false}>
          {sorted.map((receipt) => (
            <Summary
              key={receipt.id}
              receipt={receipt}
              isOwner={!receipt.isShared || receipt.ownerId === deviceId}
              onDelete={() => removeReceipt(receipt.id)}
              onClick={() => router.push(billHref(receipt, deviceId))}
            />
          ))}
        </AnimatePresence>
      </ul>
    </section>
  )
}
