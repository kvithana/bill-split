import type { Metadata } from "next"
import Link from "next/link"
import { CloudOff } from "lucide-react"
import { Rule } from "@/components/bill/primitives"

export const metadata: Metadata = { title: "Offline" }

/** Shown by the service worker for a page that needs the network and isn't saved yet. */
export default function OfflinePage() {
  return (
    <div className="min-h-dvh bg-counter px-3 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <div className="paper-shadow mx-auto max-w-[460px] animate-print-in">
        <div className="paper torn-both px-6 pb-10 pt-10 text-center">
          <CloudOff className="mx-auto h-8 w-8" aria-hidden />
          <h1 className="mt-4 text-[26px] font-bold uppercase leading-tight tracking-[0.03em]">You&apos;re offline</h1>
          <p className="mx-auto mt-3 max-w-[30ch] text-[15px] text-subtle">
            This page needs a connection. Bills you&apos;ve opened on this phone still work, and changes send when you&apos;re back online.
          </p>
          <Rule className="my-6" />
          <Link href="/" className="flex h-12 w-full items-center justify-center bg-ink text-[15px] font-semibold uppercase tracking-[0.08em] text-page">
            Your bills
          </Link>
        </div>
      </div>
    </div>
  )
}
