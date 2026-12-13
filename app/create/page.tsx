"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import ReceiptImport from "@/components/receipt-upload"
import { StyledErrorBoundary } from "@/components/styled-error-boundary"

export default function CreatePage() {
  const router = useRouter()
  return (
    <StyledErrorBoundary>
      <div className="min-h-dvh bg-page">
        <header className="bg-brand-strip text-white">
          <div className="mx-auto max-w-2xl px-2 pb-6 pt-[max(0.5rem,env(safe-area-inset-top))]">
            <Link href="/" aria-label="Back to your bills" className="flex h-11 w-11 items-center justify-center rounded-full transition-colors hover:bg-white/10">
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div className="mt-2 px-2">
              <h1 className="font-display text-[36px] font-semibold leading-[1.05]">New bill</h1>
              <p className="mt-2 text-[17px] text-white/85">Add a photo of the receipt. We&apos;ll read the items and prices for you.</p>
            </div>
          </div>
        </header>
        <ReceiptImport onDone={(id) => router.replace("/view?id=" + id + "&s=1")} />
      </div>
    </StyledErrorBoundary>
  )
}
