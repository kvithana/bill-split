import type { Receipt } from "@/lib/types"

/** Everything a write can change. `hash`, `lastSyncedAt` and ids that never change are excluded. */
export type HashedFields = Pick<
  Receipt,
  "lineItems" | "people" | "adjustments" | "billName" | "metadata" | "isSettled" | "shareKey"
>

/**
 * SHA-256 of a bill's editable content. The server stores it alongside the bill and only
 * writes if the stored hash is still the one it read (compare-and-swap), so two writes can
 * never silently overwrite each other. Uses Web Crypto: same result in browsers and Node.
 */
export async function computeReceiptHash(receipt: HashedFields): Promise<string> {
  const data = JSON.stringify({
    lineItems: receipt.lineItems,
    people: receipt.people,
    adjustments: receipt.adjustments,
    billName: receipt.billName ?? null,
    metadata: receipt.metadata ?? null,
    isSettled: receipt.isSettled ?? false,
    shareKey: receipt.shareKey ?? null,
  })
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(data))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("")
}
