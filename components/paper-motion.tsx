"use client"

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react"
import Link from "next/link"
import { cn } from "@/lib/utils"

/**
 * Receipts move like paper: they print in from the top a line at a time, and when you
 * leave one it drops away out of the bottom of the screen before the next prints.
 */

/** How long a receipt takes to drop out; matches `animate-paper-out`. */
export const PAPER_OUT_MS = 300

function animates(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

type Leave = (then: () => void) => void
const LeaveContext = createContext<{ leaving: boolean; leave: Leave } | null>(null)

export function LeaveProvider({ children }: { children: ReactNode }) {
  const [leaving, setLeaving] = useState(false)
  const busy = useRef(false)
  const leave = useCallback<Leave>((then) => {
    if (!animates()) return then()
    if (busy.current) return
    busy.current = true
    setLeaving(true)
    window.setTimeout(then, PAPER_OUT_MS)
  }, [])
  const value = useMemo(() => ({ leaving, leave }), [leaving, leave])
  return <LeaveContext.Provider value={value}>{children}</LeaveContext.Provider>
}

/** Run `then` once the receipt has dropped away (at once without motion, or outside a provider). */
export function useLeave(): Leave {
  return useContext(LeaveContext)?.leave ?? ((then) => then())
}

/** A receipt that prints in, and drops out when its screen is left. */
export function PrintedPaper({ className, children }: { className?: string; children: ReactNode }) {
  const leaving = useContext(LeaveContext)?.leaving ?? false
  return <div className={cn("paper-shadow", leaving ? "pointer-events-none animate-paper-out" : "animate-print-in", className)}>{children}</div>
}

/** A link that lets the receipt drop away first. Modified clicks (new tab) behave as normal. */
export function LeaveLink({ onClick, ...props }: ComponentProps<typeof Link>) {
  const leave = useLeave()
  const bypass = useRef(false)
  return (
    <Link
      {...props}
      onClick={(event) => {
        onClick?.(event)
        if (event.defaultPrevented) return
        if (bypass.current) {
          bypass.current = false
          return
        }
        if (!animates() || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
        event.preventDefault()
        const link = event.currentTarget
        leave(() => {
          bypass.current = true
          link.click()
        })
      }}
    />
  )
}
