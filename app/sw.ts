import { defaultCache } from "@serwist/next/worker"
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist"
import { CacheFirst, ExpirationPlugin, Serwist } from "serwist"

// This declares the value of `injectionPoint` to TypeScript.
// `injectionPoint` is the string that will be replaced by the
// actual precache manifest. By default, this string is set to
// `"self.__SW_MANIFEST"`.
declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined
  }
}

declare const self: ServiceWorkerGlobalScope

/** Where a photo shared to the app waits until /create picks it up. */
const SHARED_CACHE = "shared-receipt"
const SHARED_URL = "/shared-receipt"

/**
 * Share a photo to Split from the share sheet: keep it, then open the new bill screen,
 * which scans it. Registered before Serwist so it answers this POST first.
 */
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== "POST" || url.pathname !== "/share-target") return
  event.respondWith(
    (async () => {
      try {
        const form = await event.request.formData()
        const file = form.get("receipt")
        if (file instanceof File && file.type.startsWith("image/")) {
          const cache = await caches.open(SHARED_CACHE)
          await cache.put(
            SHARED_URL,
            new Response(file, { headers: { "Content-Type": file.type, "X-File-Name": encodeURIComponent(file.name || "receipt.jpg") } })
          )
          return Response.redirect("/create?shared=1", 303)
        }
      } catch {
        // Fall through to a plain new bill
      }
      return Response.redirect("/create", 303)
    })()
  )
})

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  precacheOptions: {
    // Every bill on this device is /view?id=…, one page that reads the id itself, so one
    // saved copy opens any bill offline.
    ignoreURLParametersMatching: [/^id$/, /^s$/, /^utm_/],
    cleanupOutdatedCaches: true,
  },
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    // Receipt photos don't change: keep them for "Original receipt" offline.
    {
      matcher: ({ url, request }) => request.destination === "image" && url.hostname.endsWith(".blob.vercel-storage.com"),
      handler: new CacheFirst({
        cacheName: "receipt-photos",
        plugins: [new ExpirationPlugin({ maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 90 })],
      }),
    },
    ...defaultCache,
  ],
  // A page that needs the network and isn't saved yet
  fallbacks: {
    entries: [{ url: "/offline", matcher: ({ request }) => request.destination === "document" }],
  },
})

serwist.addEventListeners()
