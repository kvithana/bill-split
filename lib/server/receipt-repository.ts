import type { Receipt } from "@/lib/types"
import { computeReceiptHash } from "@/lib/receipt/hash"
import { fromRow, toRow } from "@/lib/receipt/row-mapper"
import { normalizeReceipt } from "@/lib/split/normalize"
import { applyOps, OpError, type Op, type OpContext } from "@/lib/split/ops"
import { generateShareKey } from "@/lib/id"
import { supabaseReceiptTable, type ReceiptTable } from "./receipt-table"

export class ConflictError extends Error {
  constructor(message = "This bill is busy — please try again.") {
    super(message)
    this.name = "ConflictError"
  }
}

export type MutationResult = { ok: true; receipt: Receipt } | { ok: false; error: OpError }

async function seal(receipt: Receipt, now: string): Promise<Receipt> {
  const normalized = normalizeReceipt(receipt)
  return { ...normalized, lastSyncedAt: now, hash: await computeReceiptHash(normalized) }
}

export class ReceiptRepository {
  constructor(
    private readonly table: ReceiptTable = supabaseReceiptTable,
    private readonly clock: () => string = () => new Date().toISOString(),
    private readonly maxAttempts = 6
  ) {}

  async get(id: string): Promise<Receipt | null> {
    const row = await this.table.findById(id)
    return row ? fromRow(row) : null
  }

  async getByShareKey(shareKey: string): Promise<Receipt | null> {
    const row = await this.table.findByShareKey(shareKey)
    return row ? fromRow(row) : null
  }

  async listByDevice(deviceId: string): Promise<Receipt[]> {
    return (await this.table.listByDevice(deviceId)).map(fromRow)
  }

  async delete(id: string, ownerId: string): Promise<boolean> {
    return this.table.deleteOwned(id, ownerId)
  }

  /**
   * Put a bill that so far only lived on the owner's device into the cloud so it can be
   * shared. The server chooses the share key. Re-sharing an already uploaded bill (e.g. a
   * retry after a dropped response) returns the stored copy instead of overwriting it.
   */
  async share(receipt: Receipt, ownerId: string): Promise<Receipt> {
    const existing = await this.get(receipt.id)
    if (existing) {
      if (existing.ownerId !== ownerId) throw new ConflictError("A different bill already uses this id.")
      if (existing.shareKey) return existing
      return this.mutateRaw(receipt.id, (r) => ({ ...r, shareKey: generateShareKey() }))
    }

    const now = this.clock()
    const sealed = await seal(
      {
        ...receipt,
        ownerId,
        deviceId: ownerId,
        isShared: true,
        shareKey: generateShareKey(),
      },
      now
    )
    await this.table.insert(toRow(sealed))
    return sealed
  }

  /** New share key; the old link stops working immediately. */
  async rotateShareKey(id: string): Promise<Receipt> {
    return this.mutateRaw(id, (r) => ({ ...r, shareKey: generateShareKey() }))
  }

  /**
   * Apply operations to the latest stored bill with compare-and-swap. If someone else wrote
   * in between, re-read and re-apply — operations are absolute, so this merges concurrent
   * edits instead of rejecting them. Business-rule failures (locked, forbidden, …) are
   * returned, not retried.
   */
  async applyOps(id: string, ops: Op[], ctx: Omit<OpContext, "now">): Promise<MutationResult | null> {
    for (let attempt = 0; attempt < this.maxAttempts; attempt++) {
      const row = await this.table.findById(id)
      if (!row) return null
      const current = fromRow(row)
      const now = this.clock()
      const result = applyOps(current, ops, { ...ctx, now })
      if (!result.ok) return result

      const sealed = await seal(result.receipt, now)
      if (sealed.hash === row.hash) return { ok: true, receipt: current } // nothing changed
      if (await this.table.updateIfHash(id, row.hash, toRow(sealed))) return { ok: true, receipt: sealed }
    }
    throw new ConflictError()
  }

  private async mutateRaw(id: string, change: (r: Receipt) => Receipt): Promise<Receipt> {
    for (let attempt = 0; attempt < this.maxAttempts; attempt++) {
      const row = await this.table.findById(id)
      if (!row) throw new Error("Bill not found")
      const sealed = await seal(change(fromRow(row)), this.clock())
      if (await this.table.updateIfHash(id, row.hash, toRow(sealed))) return sealed
    }
    throw new ConflictError()
  }
}

export const receipts = new ReceiptRepository()
