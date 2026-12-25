"use client"

import { useState } from "react"
import { Check, Copy, ExternalLink, MoreHorizontal, MoreVertical } from "lucide-react"
import { Button } from "@/components/ui/button"
import { chromeIntentUrl, type InAppBrowser } from "@/lib/client/in-app-browser"

/**
 * In place of making a bill inside another app's browser: why not, and the way out to a
 * real one, where bills stay on the phone.
 */
export function OpenInBrowser({ browser }: { browser: InAppBrowser }) {
  const [copied, setCopied] = useState(false)
  const where = browser.app ? `${browser.app}'s browser` : "a browser inside another app"
  const real = browser.platform === "ios" ? "Safari" : browser.platform === "android" ? "Chrome" : "your browser"

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2400)
    } catch {
      // Some in-app browsers refuse the clipboard; the menu route still works.
    }
  }

  return (
    <div className="text-center">
      <h2 className="text-[20px] font-bold uppercase tracking-[0.04em]">Open in {real}</h2>
      <p className="mx-auto mt-3 max-w-[32ch] text-[15px]">
        You&apos;re in {where}. Bills you make here can disappear when you close it, and won&apos;t be there when you open Split in {real}.
      </p>
      <div className="mt-6 flex flex-col gap-2">
        {browser.platform === "android" && (
          <Button size="lg" type="button" onClick={() => window.location.assign(chromeIntentUrl(window.location.href))}>
            <ExternalLink /> Open in Chrome
          </Button>
        )}
        <Button size="lg" variant={browser.platform === "android" ? "outline" : "default"} type="button" onClick={copy}>
          {copied ? <Check /> : <Copy />} {copied ? "Link copied" : "Copy link"}
        </Button>
      </div>
      <p className="mx-auto mt-4 max-w-[32ch] text-sm text-subtle">
        Or tap the menu{" "}
        {browser.platform === "android" ? <MoreVertical className="mx-0.5 inline h-4 w-4 align-[-3px]" aria-hidden /> : <MoreHorizontal className="mx-0.5 inline h-4 w-4 align-[-3px]" aria-hidden />}{" "}
        and choose &ldquo;Open in {browser.platform === "ios" ? "external browser" : real}&rdquo;.
      </p>
    </div>
  )
}
