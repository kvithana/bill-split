"use client"

import { useSyncExternalStore } from "react"
import { detectInAppBrowser, type InAppBrowser } from "@/lib/client/in-app-browser"

let cached: { ua: string; result: InAppBrowser | null } | null = null
const read = () => {
  const ua = navigator.userAgent
  if (cached?.ua !== ua) cached = { ua, result: detectInAppBrowser(ua) }
  return cached.result
}

/** The in-app browser this page is open in, if any. Never one while rendering on the server. */
export function useInAppBrowser(): InAppBrowser | null {
  return useSyncExternalStore(
    () => () => {},
    read,
    () => null
  )
}
