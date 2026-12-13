"use client"

import { useEffect, useMemo, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import type { Receipt } from "@/lib/types"
import { useReceiptStore, useStoreHydrated } from "@/data/state"
import { getDeviceId } from "@/lib/device-id"
import Summary from "./summary"

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.1 } },
}

/** Where a bill opens: bills you started open by id; bills you joined open by their link. */
export function billHref(receipt: Receipt, deviceId: string | undefined): string {
  const isGuestCopy = receipt.isShared && receipt.shareKey && (!receipt.ownerId || receipt.ownerId !== deviceId)
  return isGuestCopy ? `/s/${receipt.shareKey}` : `/view?id=${encodeURIComponent(receipt.id)}`
}

export function ReceiptListLoader({ onOpen }: { onOpen: (href: string) => void }) {
  const hydrated = useStoreHydrated()
  const receipts = useReceiptStore((state) => state.receipts)
  const removeReceipt = useReceiptStore((state) => state.removeReceipt)
  const [deviceId, setDeviceId] = useState<string>()
  useEffect(() => setDeviceId(getDeviceId()), [])

  const sorted = useMemo(() => Object.values(receipts).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [receipts])

  if (!hydrated || sorted.length === 0) return null

  return (
    <motion.div variants={container} initial="hidden" animate="show" className="flex w-full flex-col gap-4">
      <AnimatePresence mode="popLayout">
        {sorted.map((receipt) => (
          <Summary
            key={receipt.id}
            receipt={receipt}
            isOwner={!receipt.isShared || receipt.ownerId === deviceId}
            onDelete={() => removeReceipt(receipt.id)}
            onClick={() => onOpen(billHref(receipt, deviceId))}
          />
        ))}
      </AnimatePresence>
    </motion.div>
  )
}
