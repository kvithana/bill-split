import { useEffect, useState } from "react"
import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"
import type { Receipt } from "@/lib/types"
import { normalizeReceipt } from "@/lib/split/normalize"

/**
 * Bills this device knows about, persisted in localStorage. For device-only bills this is
 * the source of truth; for shared bills it is a cache so the home list and offline opens
 * show the last known state.
 */
export type ReceiptStore = {
  receipts: Record<string, Receipt>
  putReceipt: (receipt: Receipt) => void
  removeReceipt: (id: string) => void
}

export const useReceiptStore = create<ReceiptStore>()(
  persist(
    (set) => ({
      receipts: {},
      putReceipt: (receipt) => set((state) => ({ receipts: { ...state.receipts, [receipt.id]: receipt } })),
      removeReceipt: (id) =>
        set((state) => {
          const { [id]: _removed, ...rest } = state.receipts
          return { receipts: rest }
        }),
    }),
    {
      name: "receipts",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ receipts: state.receipts }),
      // v0 bills used the "unallocated" pseudo-person and untyped splits.
      migrate: (persisted) => {
        const receipts = (persisted as { receipts?: Record<string, Receipt> })?.receipts ?? {}
        return {
          receipts: Object.fromEntries(
            Object.entries(receipts).map(([id, r]) => [id, normalizeReceipt(r)])
          ),
        }
      },
    }
  )
)

/** True once localStorage has been read, so "no bills" isn't flashed before hydration. */
export function useStoreHydrated(): boolean {
  const [hydrated, setHydrated] = useState(false)
  useEffect(() => {
    if (useReceiptStore.persist.hasHydrated()) setHydrated(true)
    return useReceiptStore.persist.onFinishHydration(() => setHydrated(true))
  }, [])
  return hydrated
}
