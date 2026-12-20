"use client"

import { useEffect, useMemo, useState } from "react"
import { AnimatePresence } from "framer-motion"
import { useRouter } from "next/navigation"
import type { Receipt } from "@/lib/types"
import { useReceiptStore, useStoreHydrated } from "@/data/state"
import { getDeviceId } from "@/lib/device-id"
import Summary from "./summary"
import { useLeave } from "@/components/paper-motion"

/** Where a bill opens: bills you started open by id; bills you joined open by their link. */
export function billHref(receipt: Receipt, deviceId: string | undefined): string {
  const isGuestCopy = receipt.isShared && receipt.shareKey && (!receipt.ownerId || receipt.ownerId !== deviceId)
  return isGuestCopy ? `/s/${receipt.shareKey}` : `/view?id=${encodeURIComponent(receipt.id)}`
}

export function ReceiptListLoader() {
  const router = useRouter()
  const leave = useLeave()
  const hydrated = useStoreHydrated()
  const receipts = useReceiptStore((state) => state.receipts)
  const removeReceipt = useReceiptStore((state) => state.removeReceipt)
  const [deviceId, setDeviceId] = useState<string>()
  useEffect(() => setDeviceId(getDeviceId()), [])

  const sorted = useMemo(() => Object.values(receipts).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [receipts])

  if (!hydrated) return null

  if (sorted.length === 0) {
    return (
      <section className="px-6 pt-6 text-center">
        <p className="text-[15px] text-subtle">No bills yet.</p>
      </section>
    )
  }

  return (
    <section aria-label="Your bills" className="pt-5">
      <h2 className="caps px-6 pb-1 text-[13px] text-subtle">Your bills</h2>
      <ul>
        <AnimatePresence initial={false}>
          {sorted.map((receipt) => (
            <Summary
              key={receipt.id}
              receipt={receipt}
              isOwner={!receipt.isShared || receipt.ownerId === deviceId}
              onDelete={() => removeReceipt(receipt.id)}
              onClick={() => leave(() => router.push(billHref(receipt, deviceId)))}
            />
          ))}
        </AnimatePresence>
      </ul>
    </section>
  )
}
