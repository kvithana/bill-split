// @vitest-environment node
import { describe, expect, it } from "vitest"
import { ConflictError, ReceiptRepository } from "../receipt-repository"
import { createMemoryReceiptTable, type ReceiptTable } from "../receipt-table"
import { toRow } from "@/lib/receipt/row-mapper"
import { LEGACY_UNALLOCATED_ID } from "@/lib/split/normalize"
import { alex, bill, item, sam } from "@/test/fixtures"

const OWNER = "owner-device-1234"
const clock = () => "2026-12-13T09:00:00.000Z"

async function sharedBill() {
  const table = createMemoryReceiptTable()
  const repo = new ReceiptRepository(table, clock)
  const saved = await repo.share(
    bill({ people: [alex, sam], lineItems: [item("pizza", 2400), item("beer", 3000, { quantity: 3 })] }),
    OWNER
  )
  return { table, repo, saved }
}

describe("ReceiptRepository.share", () => {
  it("stores the bill with a server-chosen share key, owner and hash", async () => {
    const { saved, table } = await sharedBill()
    expect(saved.shareKey).toMatch(/^[0-9a-z]{22}$/)
    expect(saved).toMatchObject({ ownerId: OWNER, deviceId: OWNER, isShared: true, lastSyncedAt: clock() })
    expect(saved.hash).toMatch(/^[0-9a-f]{64}$/)
    expect(table.rows.get(saved.id)?.hash).toBe(saved.hash)
  })

  it("ignores a share key or owner sent by the client", async () => {
    const repo = new ReceiptRepository(createMemoryReceiptTable(), clock)
    const saved = await repo.share(bill({ shareKey: "chosen-by-client", ownerId: "someone-else" }), OWNER)
    expect(saved.shareKey).not.toBe("chosen-by-client")
    expect(saved.ownerId).toBe(OWNER)
  })

  it("returns the stored copy when the same owner shares again (retry-safe)", async () => {
    const { repo, saved } = await sharedBill()
    const again = await repo.share(bill(), OWNER)
    expect(again.shareKey).toBe(saved.shareKey)
  })

  it("refuses to let another device claim an existing bill id", async () => {
    const { repo } = await sharedBill()
    await expect(repo.share(bill(), "intruder-device-99")).rejects.toBeInstanceOf(ConflictError)
  })

  it("can be found by share key", async () => {
    const { repo, saved } = await sharedBill()
    expect((await repo.getByShareKey(saved.shareKey!))?.id).toBe(saved.id)
    expect(await repo.getByShareKey("nope-nope-nope")).toBeNull()
  })
})

describe("ReceiptRepository.applyOps", () => {
  it("applies operations and bumps the hash", async () => {
    const { repo, saved } = await sharedBill()
    const result = await repo.applyOps(saved.id, [{ type: "item.claim", itemId: "pizza", personId: alex.id, portions: 1 }], { role: "guest" })
    expect(result?.ok).toBe(true)
    if (!result?.ok) return
    expect(result.receipt.lineItems[0].splitting?.portions).toEqual([{ personId: alex.id, portions: 1 }])
    expect(result.receipt.hash).not.toBe(saved.hash)
  })

  it("merges concurrent writers: a write that loses the race is re-applied, not rejected", async () => {
    const { table, repo, saved } = await sharedBill()

    // Simulate Sam's write landing between Alex's read and Alex's write.
    let interfered = false
    const racing: ReceiptTable = {
      ...table,
      async updateIfHash(id, expected, row) {
        if (!interfered) {
          interfered = true
          await repo.applyOps(id, [{ type: "item.claim", itemId: "beer", personId: sam.id, portions: 2 }], { role: "guest" })
        }
        return table.updateIfHash(id, expected, row)
      },
    }
    const alexRepo = new ReceiptRepository(racing, clock)
    const result = await alexRepo.applyOps(saved.id, [{ type: "item.claim", itemId: "beer", personId: alex.id, portions: 1 }], { role: "guest" })

    expect(result?.ok).toBe(true)
    const final = await repo.get(saved.id)
    expect(final?.lineItems[1].splitting?.portions).toEqual([
      { personId: sam.id, portions: 2 },
      { personId: alex.id, portions: 1 },
    ])
  })

  it("gives up with a ConflictError if it keeps losing", async () => {
    const { table, saved } = await sharedBill()
    const alwaysBusy: ReceiptTable = { ...table, updateIfHash: async () => false }
    const repo = new ReceiptRepository(alwaysBusy, clock, 3)
    await expect(
      repo.applyOps(saved.id, [{ type: "item.claim", itemId: "pizza", personId: alex.id, portions: 1 }], { role: "guest" })
    ).rejects.toBeInstanceOf(ConflictError)
  })

  it("returns business-rule errors without writing", async () => {
    const { repo, saved, table } = await sharedBill()
    const result = await repo.applyOps(saved.id, [{ type: "bill.lock", locked: true }], { role: "guest" })
    expect(result).toMatchObject({ ok: false, error: { code: "forbidden" } })
    expect(table.rows.get(saved.id)?.hash).toBe(saved.hash)
  })

  it("does not write when nothing changed", async () => {
    const { repo, saved, table } = await sharedBill()
    const before = table.rows.get(saved.id)
    await repo.applyOps(saved.id, [{ type: "item.claim", itemId: "pizza", personId: alex.id, portions: 0 }], { role: "guest" })
    expect(table.rows.get(saved.id)).toEqual(before)
  })

  it("returns null for unknown bills", async () => {
    const { repo } = await sharedBill()
    expect(await repo.applyOps("missing", [{ type: "bill.lock", locked: true }], { role: "owner" })).toBeNull()
  })

  it("upgrades legacy rows on read and writes them back in the new shape", async () => {
    const table = createMemoryReceiptTable([
      {
        ...toRow(
          bill({
            id: "legacy-bill-1",
            people: [alex],
            lineItems: [
              {
                id: "beer",
                name: "Beer",
                quantity: 2,
                totalPriceInCents: 2000,
                splitting: { portions: [{ personId: LEGACY_UNALLOCATED_ID, portions: 2 }] },
              },
            ],
            shareKey: "legacy-share-key",
          })
        ),
        hash: "old-hash",
      },
    ])
    const repo = new ReceiptRepository(table, clock)
    const result = await repo.applyOps("legacy-bill-1", [{ type: "item.claim", itemId: "beer", personId: alex.id, portions: 1 }], { role: "guest" })
    expect(result?.ok && result.receipt.lineItems[0].splitting).toEqual({
      method: "units",
      portions: [{ personId: alex.id, portions: 1 }],
    })
    expect(table.rows.get("legacy-bill-1")?.line_items[0]).toMatchObject({ splitting: { method: "units" } })
  })
})

describe("ReceiptRepository.rotateShareKey", () => {
  it("replaces the key so the old link stops working", async () => {
    const { repo, saved } = await sharedBill()
    const rotated = await repo.rotateShareKey(saved.id)
    expect(rotated.shareKey).not.toBe(saved.shareKey)
    expect(await repo.getByShareKey(saved.shareKey!)).toBeNull()
    expect((await repo.getByShareKey(rotated.shareKey!))?.id).toBe(saved.id)
  })
})
