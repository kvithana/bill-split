"use client"

import { LeaveLink, LeaveProvider, PrintedPaper } from "@/components/paper-motion"
import { ReceiptListLoader } from "@/components/receipt-list-loader"
import { InstallPrompt } from "@/components/install-prompt"
import { Rule } from "@/components/bill/primitives"
import { MyName } from "@/components/my-name"

export default function Home() {
  return (
    <LeaveProvider>
    <div className="min-h-dvh overflow-clip bg-counter px-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto max-w-[460px]">
        {/* One receipt, fresh off the printer */}
        <PrintedPaper>
          <div className="paper torn-bottom pb-10 pt-[max(2.75rem,calc(env(safe-area-inset-top)+1.5rem))]">
            <header className="px-6 text-center">
              <h1 className="text-[32px] font-bold uppercase leading-none tracking-[0.04em]">Split // it</h1>
              <p className="mt-3 text-[15px] text-subtle">Scan a receipt. Everyone ticks what they had.</p>
              <LeaveLink
                href="/create"
                className="mt-6 flex h-12 w-full items-center justify-center bg-ink text-[15px] font-semibold uppercase tracking-[0.08em] text-page transition-transform active:translate-y-px"
              >
                New bill
              </LeaveLink>
              <div className="mt-7">
                <MyName />
              </div>
            </header>
            <Rule className="mx-6 mt-8" />
            <ReceiptListLoader />
          </div>
        </PrintedPaper>

        <footer className="mt-8 space-y-4 text-center">
          <InstallPrompt />
          <p className="text-[13px] text-counter-ink">
            By Kalana Vithana · Build {process.env.COMMIT_HASH}
          </p>
        </footer>
      </div>
    </div>
    </LeaveProvider>
  )
}
