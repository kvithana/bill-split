"use client"

import { motion } from "framer-motion"
import { useEffect, useState } from "react"
import { Download, Share, X } from "lucide-react"
import { useStandalone } from "../hooks/use-standalone"

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }

// Chrome offers installing once, early, often before this component mounts: keep the offer.
let deferred: InstallEvent | null = null
const listeners = new Set<() => void>()
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault()
    deferred = event as InstallEvent
    listeners.forEach((l) => l())
  })
  window.addEventListener("appinstalled", () => {
    deferred = null
    listeners.forEach((l) => l())
  })
}

/**
 * Put the app on the home screen: a real Install button where the browser offers one
 * (Android, desktop Chrome), and how-to on iPhone, where it has to be done by hand.
 */
export function InstallPrompt() {
  const isStandalone = useStandalone()
  const [isIOS, setIsIOS] = useState(false)
  const [isDismissed, setIsDismissed] = useState(true) // hidden until we've checked
  const [offer, setOffer] = useState<InstallEvent | null>(null)

  useEffect(() => {
    setIsDismissed(Boolean(localStorage.getItem("installPromptDismissed")))
    setIsIOS(/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1))
    const sync = () => setOffer(deferred)
    sync()
    listeners.add(sync)
    return () => {
      listeners.delete(sync)
    }
  }, [])

  const dismiss = () => {
    localStorage.setItem("installPromptDismissed", "true")
    setIsDismissed(true)
  }

  if (isStandalone || isDismissed || (!offer && !isIOS)) return null

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1 }} className="flex items-center justify-center gap-1 text-[13px] text-counter-ink">
      {offer ? (
        <button
          type="button"
          onClick={async () => {
            await offer.prompt()
            await offer.userChoice
            deferred = null
            setOffer(null)
          }}
          className="flex h-11 items-center gap-2 px-3 font-semibold uppercase tracking-[0.08em]"
        >
          <Download className="h-4 w-4" /> Install the app
        </button>
      ) : (
        <span>
          Install: tap <Share className="inline h-3.5 w-3.5 align-[-2px]" /> then “Add to Home Screen”
        </span>
      )}
      <button onClick={dismiss} className="flex h-11 w-11 items-center justify-center" aria-label="Dismiss">
        <X className="h-4 w-4" />
      </button>
    </motion.div>
  )
}
