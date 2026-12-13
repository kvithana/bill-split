"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { AnimatePresence } from "framer-motion"
import { useRouter } from "next/navigation"
import type { Receipt } from "@/lib/types"
import { useReceiptStore, useStoreHydrated } from "@/data/state"
import { getDeviceId } from "@/lib/device-id"
import Summary from "./summary"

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
      <section className="mx-4 rounded-2xl bg-zone p-6">
        <h2 className="font-display text-[22px] font-semibold">No bills yet</h2>
        <p className="mt-1 text-base text-subtle">Take a photo of a receipt and we&apos;ll pull out the items. Or see how it works with a demo bill.</p>
        <Link href="/create" className="mt-4 inline-flex h-11 items-center text-base font-medium text-brand-text underline-offset-4 hover:underline">
          Start a bill
        </Link>
      </section>
    )
  }

  return (
    <section aria-label="Your bills">
      <div className="flex items-baseline justify-between px-4 pb-2">
        <h2 className="font-display text-lg font-semibold">Your bills</h2>
        <span className="text-sm text-subtle">Swipe left to remove</span>
      </div>
      <ul className="divide-y divide-line border-y border-line">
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
