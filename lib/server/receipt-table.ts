import { after } from "next/server"
import { BILL_CHANGED, billChannel } from "@/lib/realtime"
import { supabase } from "@/lib/supabase/client"
import type { ReceiptRow } from "@/lib/receipt/row-mapper"

/**
 * The handful of queries the app needs, behind an interface so the repository can be
 * tested against an in-memory table with the same semantics.
 */
export interface ReceiptTable {
  findById(id: string): Promise<ReceiptRow | null>
  findByShareKey(shareKey: string): Promise<ReceiptRow | null>
  insert(row: ReceiptRow): Promise<void>
  /** Write `row` only if the stored hash is still `expectedHash`. Returns false on conflict. */
  updateIfHash(id: string, expectedHash: string, row: ReceiptRow): Promise<boolean>
  listByDevice(deviceId: string): Promise<ReceiptRow[]>
  deleteOwned(id: string, ownerId: string): Promise<boolean>
}

const NOT_FOUND = "PGRST116"

/** Tell open copies of the bill to refetch. The save already succeeded, so failures only get logged. */
async function announceChange(id: string): Promise<void> {
  try {
    const result = await supabase.channel(billChannel(id)).httpSend(BILL_CHANGED, {}, { timeout: 5000 })
    if (!result.success) console.error("[realtime] broadcast failed:", result.error)
  } catch (e) {
    console.error("[realtime] broadcast failed:", e)
  }
}

export const supabaseReceiptTable: ReceiptTable = {
  async findById(id) {
    const { data, error } = await supabase.from("receipts").select("*").eq("id", id).single()
    if (error?.code === NOT_FOUND) return null
    if (error) throw new Error(`Failed to load bill: ${error.message}`)
    return data as ReceiptRow
  },

  async findByShareKey(shareKey) {
    const { data, error } = await supabase.from("receipts").select("*").eq("share_key", shareKey).single()
    if (error?.code === NOT_FOUND) return null
    if (error) throw new Error(`Failed to load bill: ${error.message}`)
    return data as ReceiptRow
  },

  async insert(row) {
    const { error } = await supabase.from("receipts").insert(row)
    if (error) throw new Error(`Failed to save bill: ${error.message}`)
  },

  async updateIfHash(id, expectedHash, row) {
    const { data, error } = await supabase
      .from("receipts")
      .update(row)
      .eq("id", id)
      .eq("hash", expectedHash)
      .select("id")
    if (error) throw new Error(`Failed to save bill: ${error.message}`)
    const saved = (data ?? []).length > 0
    if (saved) after(() => announceChange(id))
    return saved
  },

  async listByDevice(deviceId) {
    // deviceId is validated by the caller (alphanumeric), so it is safe inside the filter string.
    const { data, error } = await supabase
      .from("receipts")
      .select("*")
      .or(`owner_id.eq.${deviceId},device_id.eq.${deviceId}`)
    if (error) throw new Error(`Failed to list bills: ${error.message}`)
    return (data ?? []) as ReceiptRow[]
  },

  async deleteOwned(id, ownerId) {
    const { error, count } = await supabase
      .from("receipts")
      .delete({ count: "exact" })
      .eq("id", id)
      .eq("owner_id", ownerId)
    if (error) throw new Error(`Failed to delete bill: ${error.message}`)
    return (count ?? 0) > 0
  },
}

/** In-memory table with the same compare-and-swap semantics, for tests. */
export function createMemoryReceiptTable(initial: ReceiptRow[] = []) {
  const rows = new Map(initial.map((r) => [r.id, structuredClone(r)]))
  const table: ReceiptTable & { rows: Map<string, ReceiptRow> } = {
    rows,
    async findById(id) {
      const row = rows.get(id)
      return row ? structuredClone(row) : null
    },
    async findByShareKey(shareKey) {
      const row = [...rows.values()].find((r) => r.share_key === shareKey)
      return row ? structuredClone(row) : null
    },
    async insert(row) {
      if (rows.has(row.id)) throw new Error("duplicate key")
      if (row.share_key && [...rows.values()].some((r) => r.share_key === row.share_key)) {
        throw new Error("duplicate share key")
      }
      rows.set(row.id, structuredClone(row))
    },
    async updateIfHash(id, expectedHash, row) {
      const current = rows.get(id)
      if (!current || current.hash !== expectedHash) return false
      rows.set(id, structuredClone(row))
      return true
    },
    async listByDevice(deviceId) {
      return [...rows.values()]
        .filter((r) => r.owner_id === deviceId || r.device_id === deviceId)
        .map((r) => structuredClone(r))
    },
    async deleteOwned(id, ownerId) {
      const row = rows.get(id)
      if (!row || row.owner_id !== ownerId) return false
      rows.delete(id)
      return true
    },
  }
  return table
}
