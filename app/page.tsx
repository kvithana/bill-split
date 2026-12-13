"use client"

import Link from "next/link"
import { Camera } from "lucide-react"
import { ReceiptListLoader } from "@/components/receipt-list-loader"
import { InstallPrompt } from "@/components/install-prompt"

export default function Home() {
  return (
    <div className="flex min-h-dvh flex-col bg-page">
      <header className="bg-brand-strip text-white">
        <div className="mx-auto max-w-2xl px-4 pb-8 pt-[max(3rem,env(safe-area-inset-top))]">
          <h1 className="font-display text-[44px] font-semibold leading-[1.05]">
            Split <span className="text-white/50">{"//"}</span> it
          </h1>
          <p className="mt-3 max-w-md text-[17px] text-white/85">Scan the receipt, send one link, and everyone taps what they had.</p>
          <Link
            href="/create"
            className="mt-6 inline-flex h-12 items-center gap-2 rounded-full bg-white px-5 text-base font-medium text-[#1240e0] transition-colors hover:bg-white/90"
          >
            <Camera className="h-5 w-5" /> New bill
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 pb-10 pt-6">
        <ReceiptListLoader />
      </main>

      <footer className="mx-auto flex w-full max-w-2xl flex-col items-center gap-4 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <InstallPrompt />
        <p className="text-sm text-subtle">
          By Kalana Vithana · Build {process.env.COMMIT_HASH}
        </p>
      </footer>
    </div>
  )
}
