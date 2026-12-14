"use client"

import { motion } from "framer-motion"
import { useEffect, useState } from "react"
import { Share, X } from "lucide-react"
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

  return (
    <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1 }} className="flex items-center justify-center gap-1 text-[13px] text-counter-ink">
      <span>
        {isIOS ? (
          <>
            Install: tap <Share className="inline h-3.5 w-3.5 align-[-2px]" /> then “Add to Home Screen”
          </>
        ) : (
          "Install the app from your browser menu"
        )}
      </span>
      <button onClick={handleDismiss} className="flex h-11 w-11 items-center justify-center" aria-label="Dismiss">
        <X className="h-4 w-4" />
      </button>
    </motion.p>
  )
}
