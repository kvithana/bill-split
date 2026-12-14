"use client"

import { useMemo, useState } from "react"
import { motion, useDragControls, useMotionValue, type PanInfo } from "framer-motion"
import { Trash2 } from "lucide-react"
import { differenceInDays, format, formatDistanceToNow } from "date-fns"
import type { Receipt } from "@/lib/types"
import { computeSplit } from "@/lib/split/engine"
import { makeMoney } from "@/lib/currency"

interface SummaryProps {
  receipt: Receipt
  onDelete: () => void
  onClick: () => void
  isOwner?: boolean
}

function when(date: string) {
  const d = new Date(date)
  return differenceInDays(new Date(), d) > 4 ? format(d, "d MMM yyyy") : formatDistanceToNow(d, { addSuffix: true })
}

/** One bill in the home list. Swipe left to remove it from this device. */
export default function Summary({ receipt, onDelete, onClick, isOwner = true }: SummaryProps) {
  const { metadata, billName, createdAt, people } = receipt
  const split = useMemo(() => computeSplit(receipt), [receipt])
  const money = useMemo(() => makeMoney(receipt, split), [receipt, split])
  const dragControls = useDragControls()
  const x = useMotionValue(0)
  const [dragged, setDragged] = useState(false)

  const details = [
    when(createdAt),
    people.length > 0 ? `${people.length} ${people.length === 1 ? "person" : "people"}` : null,
    receipt.isSettled ? "Finalised" : receipt.isShared ? (isOwner ? "Shared" : "Joined") : null,
  ].filter(Boolean)

  function handleDragEnd(_: unknown, info: PanInfo) {
    if (info.offset.x < -96) onDelete()
    else x.set(0)
    setTimeout(() => setDragged(false), 0)
  }

  return (
    <motion.li layout initial={false} exit={{ opacity: 0, height: 0, transition: { duration: 0.2 } }} className="relative overflow-hidden">
      <div className={`absolute inset-0 flex items-center justify-end bg-danger pr-3 transition-opacity focus-within:opacity-100 ${dragged ? "opacity-100" : "opacity-0"}`}>
        <button type="button" onClick={onDelete} className="flex h-11 items-center gap-2 px-3 text-[13px] font-semibold uppercase tracking-[0.08em] text-page">
          <Trash2 className="h-5 w-5" /> Remove
          <span className="sr-only"> {metadata.businessName || billName} from this device</span>
        </button>
      </div>

      <motion.div
        style={{ x, touchAction: "pan-y" }}
        drag="x"
        dragControls={dragControls}
        dragDirectionLock
        dragConstraints={{ left: -120, right: 0 }}
        dragElastic={0.15}
        onDragStart={() => setDragged(true)}
        onDragEnd={handleDragEnd}
        className="paper relative"
      >
        <button type="button" onClick={() => !dragged && onClick()} className="flex min-h-[64px] w-full items-start gap-3 px-6 py-3 text-left">
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] uppercase">{metadata.businessName || billName || "Bill"}</span>
            {billName && metadata.businessName && <span className="block text-[13px]">{billName}</span>}
            <span className="block text-[13px] text-subtle">{details.join(" · ")}</span>
          </span>
          <span className="shrink-0 text-right">
            <span className="block text-[15px] tabular-nums">{money.bill(split.totalInCents)}</span>
            {!split.isFullyAllocated && people.length > 0 && (
              <span className="block text-[13px] text-subtle tabular-nums">{money.bill(split.unallocated.totalInCents)} open</span>
            )}
          </span>
        </button>
      </motion.div>
    </motion.li>
  )
}
