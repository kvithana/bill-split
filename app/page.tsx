"use client"

import Link from "next/link"
import { Camera } from "lucide-react"
import { ReceiptListLoader } from "@/components/receipt-list-loader"
import { InstallPrompt } from "@/components/install-prompt"
import { Rule } from "@/components/bill/primitives"

export default function Home() {
  return (
    <div className="flex min-h-dvh flex-col bg-counter">
      <div className="mx-auto w-full max-w-[460px] flex-1 px-3">
        {/* Fresh off the printer: flush with the top edge, torn at the bottom */}
        <div className="paper-shadow">
          <header className="paper torn-bottom px-6 pb-9 pt-[max(2.75rem,calc(env(safe-area-inset-top)+1.5rem))] text-center">
            <p className="caps text-[13px] text-subtle">Receipt splitter</p>
            <h1 className="mt-2 text-[44px] font-bold uppercase leading-none tracking-[0.02em]">
              Split <span className="text-subtle">{"//"}</span> it
            </h1>
            <p className="mx-auto mt-4 max-w-[30ch] text-[15px]">Scan the receipt, send one link, and everyone ticks what they had.</p>
            <Rule className="mt-6" />
            <Link
              href="/create"
              className="mt-6 flex h-12 w-full items-center justify-center gap-2 bg-ink text-[15px] font-semibold uppercase tracking-[0.08em] text-page transition-transform active:translate-y-px"
            >
              <Camera className="h-5 w-5" /> New bill
            </Link>
          </header>
        </div>

        <main className="pb-10 pt-8">
          <ReceiptListLoader />
        </main>
      </div>

      <footer className="mx-auto flex w-full max-w-[460px] flex-col items-center gap-4 px-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <InstallPrompt />
        <p className="caps text-[13px] text-counter-ink">
          By Kalana Vithana · Build {process.env.COMMIT_HASH}
        </p>
      </footer>
    </div>
  )
}
