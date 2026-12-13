"use client"

import { motion } from "framer-motion"
import { useEffect, useState } from "react"
import { Share, Plus, Download, X } from "lucide-react"
import { useStandalone } from "../hooks/use-standalone"

export function InstallPrompt() {
  const [isIOS, setIsIOS] = useState(false)
  const isStandalone = useStandalone()
  const [isDismissed, setIsDismissed] = useState(true) // Start hidden until we check localStorage

  useEffect(() => {
    // Check localStorage first
    const dismissed = localStorage.getItem("installPromptDismissed")
    setIsDismissed(!!dismissed)

    // Improved iOS detection
    const iOS =
      /iPad|iPhone|iPod/.test(navigator.userAgent) &&
      !(window as unknown as { MSStream: unknown }).MSStream

    setIsIOS(iOS)
  }, [])

  const handleDismiss = () => {
    localStorage.setItem("installPromptDismissed", "true")
    setIsDismissed(true)
  }

  // Only show when not standalone and not dismissed
  if (isStandalone || isDismissed) {
    return null
  }

  const chip = "inline-flex h-7 items-center gap-1 rounded-md bg-page px-2 text-sm text-ink"
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 1 }}
      className="relative w-full rounded-2xl bg-zone p-4 pr-12"
    >
      <button onClick={handleDismiss} className="absolute right-1 top-1 flex h-11 w-11 items-center justify-center rounded-full text-subtle hover:bg-page/60" aria-label="Dismiss">
        <X className="h-5 w-5" />
      </button>
      <p className="flex items-center gap-2 text-base font-medium">
        <Download className="h-[18px] w-[18px] text-brand-text" /> Install the app
      </p>
      <p className="mt-1 text-[15px] text-subtle">Keep your bills on this device and open them offline.</p>
      <p className="mt-3 flex flex-wrap items-center gap-2 text-[15px] text-subtle">
        {isIOS ? (
          <>
            Tap <span className={chip}><Share className="h-4 w-4" /></span> then
            <span className={chip}><Plus className="h-4 w-4" /> Add to Home Screen</span>
          </>
        ) : (
          <>
            Choose <span className={chip}><Download className="h-4 w-4" /> Install</span> in your browser menu
          </>
        )}
      </p>
    </motion.div>
  )
}
