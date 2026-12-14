import type { Receipt, ReceiptScan } from "@/lib/types"
import { generateId } from "@/lib/id"
import { normalizeReceipt } from "@/lib/split/normalize"
import { isCurrencyCode } from "@/lib/currency"

/**
 * Turn an OCR scan into a fresh bill. Scanned claims are never trusted: every line item
 * starts unclaimed, and adjustments keep only the split method the receipt implies.
 */
export function createReceiptFromScan(
  scan: ReceiptScan,
  options: { imageUrl: string; deviceId?: string; now?: string }
): Receipt {
  return normalizeReceipt({
    id: generateId(),
    createdAt: options.now ?? new Date().toISOString(),
    people: [],
    imageUrl: options.imageUrl,
    metadata: {
      businessName: scan.metadata.businessName,
      totalInCents: scan.metadata.totalInCents,
      dateAsISOString: scan.metadata.dateAsISOString,
      ...(isCurrencyCode(scan.metadata.currency?.toUpperCase()) ? { currency: scan.metadata.currency!.toUpperCase() } : {}),
    },
    lineItems: scan.lineItems.map((item) => ({
      id: generateId(),
      name: item.name,
      quantity: item.quantity,
      totalPriceInCents: Math.round(item.totalPriceInCents),
      splitting: { method: "units", portions: [] },
    })),
    adjustments: scan.adjustments.map((adj) => ({
      id: generateId(),
      name: adj.name,
      amountInCents: Math.round(adj.amountInCents),
      // "manual" claims from OCR would reference people who don't exist yet.
      splitting: { method: adj.splitting?.method === "equal" ? "equal" : "proportional" },
    })),
    ...(options.deviceId ? { ownerId: options.deviceId, deviceId: options.deviceId } : {}),
    hash: "",
  })
}
