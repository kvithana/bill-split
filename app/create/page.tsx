"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import ReceiptImport from "@/components/receipt-upload"
import { StyledErrorBoundary } from "@/components/styled-error-boundary"
import { Rule } from "@/components/bill/primitives"
import { OpenInBrowser } from "@/components/open-in-browser"
import { useInAppBrowser } from "@/hooks/use-in-app-browser"

/** A photo shared to the app (see app/sw.ts), taken once so a reload doesn't scan it again. */
async function takeSharedPhoto(): Promise<File | null> {
  if (typeof caches === "undefined") return null
  try {
    const cache = await caches.open("shared-receipt")
    const response = await cache.match("/shared-receipt")
    if (!response) return null
    await cache.delete("/shared-receipt")
    const blob = await response.blob()
    const name = decodeURIComponent(response.headers.get("X-File-Name") ?? "receipt.jpg")
    return new File([blob], name, { type: blob.type || "image/jpeg" })
  } catch {
    return null
  }
}

export default function CreatePage() {
  const router = useRouter()
  const inApp = useInAppBrowser()
  const [shared, setShared] = useState<File | null>(null)
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has("shared")) return
    void takeSharedPhoto().then((file) => {
      setShared(file)
      window.history.replaceState(null, "", "/create")
    })
  }, [])
  return (
    <StyledErrorBoundary>
      <div className="min-h-dvh bg-counter px-3 pb-10">
        <div className="mx-auto max-w-[460px] pt-[max(0.5rem,env(safe-area-inset-top))]">
          <div className="flex h-14 items-center">
            <Link href="/" aria-label="Back to your bills" className="paper flex h-11 w-11 items-center justify-center shadow-sm transition-transform active:translate-y-px">
              <ArrowLeft className="h-5 w-5" />
            </Link>
          </div>
          <div className="paper-shadow mt-2 animate-print-in">
            <div className="paper torn-both px-5 pb-10 pt-9">
              <header className="text-center">
                <p className="caps text-[13px] text-subtle">Split // it</p>
                <h1 className="mt-2 text-[30px] font-bold uppercase leading-none tracking-[0.03em]">New bill</h1>
                {!inApp && <p className="mx-auto mt-3 max-w-[32ch] text-[15px]">Add a photo of the receipt. We&apos;ll read the items and prices for you.</p>}
              </header>
              <Rule className="my-6" />
              {/* Bills live on the phone, and an in-app browser's storage doesn't last */}
              {inApp ? <OpenInBrowser browser={inApp} /> : <ReceiptImport initialFile={shared} onDone={(id) => router.replace("/view?id=" + id + "&s=1")} />}
            </div>
          </div>
        </div>
      </div>
    </StyledErrorBoundary>
  )
}
