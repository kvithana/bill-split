"use client"

import { useMemo, useState } from "react"
import { motion, useDragControls, useMotionValue, type PanInfo } from "framer-motion"
import { ChevronRight, Trash2 } from "lucide-react"
import { differenceInDays, format, formatDistanceToNow } from "date-fns"
import type { Receipt } from "@/lib/types"
import { computeSplit } from "@/lib/split/engine"
import { formatCurrency } from "@/lib/money"
import { PersonAvatar } from "@/components/bill/primitives"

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
      <div className="absolute inset-0 flex items-center justify-end bg-danger pr-2">
        <button type="button" onClick={onDelete} className="flex h-11 items-center gap-2 rounded-lg px-3 text-[15px] font-medium text-white">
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
        className="relative bg-page"
      >
        <button
          type="button"
          onClick={() => !dragged && onClick()}
          className="flex min-h-[76px] w-full items-center gap-3 px-4 py-3 text-left active:bg-ink/5"
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate font-display text-lg font-semibold leading-snug">{metadata.businessName || billName || "Bill"}</span>
            {billName && metadata.businessName && <span className="block truncate text-[15px]">{billName}</span>}
            <span className="mt-0.5 block truncate text-sm text-subtle">
              {details.join(" · ")}
              {!split.isFullyAllocated && people.length > 0 && <span className="text-brand-text"> · {formatCurrency(split.unallocated.totalInCents)} unclaimed</span>}
            </span>
          </span>
          {people.length > 0 && (
            <span className="hidden -space-x-2 min-[400px]:flex" aria-hidden>
              {people.slice(0, 3).map((p) => (
                <PersonAvatar key={p.id} people={people} personId={p.id} size="sm" className="ring-2 ring-page" />
              ))}
            </span>
          )}
          <span className="font-display text-lg font-semibold tabular-nums">{formatCurrency(split.totalInCents)}</span>
          <ChevronRight className="h-5 w-5 shrink-0 text-subtle" />
        </button>
      </motion.div>
    </motion.li>
  )
}
