"use client"

import { useEffect } from "react"
import { toast } from "@/hooks/use-toast"
import { ToastAction } from "@/components/ui/toast"

/**
 * The app's life as an installed app: say when the connection drops or comes back, and
 * when a new version has arrived (offer a reload rather than reloading mid-edit).
 */
export function PwaLifecycle() {
  useEffect(() => {
    const offline = () => toast({ title: "You're offline. Bills on this phone still work." })
    const online = () => toast({ title: "Back online" })
    window.addEventListener("offline", offline)
    window.addEventListener("online", online)

    const sw = "serviceWorker" in navigator ? navigator.serviceWorker : null
    // A first install also takes control; only a replacement is an update.
    let hadController = Boolean(sw?.controller)
    const updated = () => {
      if (!hadController) {
        hadController = true
        return
      }
      toast({
        title: "A new version is ready",
        action: (
          <ToastAction altText="Reload" onClick={() => window.location.reload()}>
            Reload
          </ToastAction>
        ),
      })
    }
    sw?.addEventListener("controllerchange", updated)

    return () => {
      window.removeEventListener("offline", offline)
      window.removeEventListener("online", online)
      sw?.removeEventListener("controllerchange", updated)
    }
  }, [])

  return null
}
