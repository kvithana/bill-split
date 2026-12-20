// @vitest-environment node
import { describe, expect, it, vi } from "vitest"
import { BillSync, type Transport } from "../bill-sync"
import { ApiError, type Access } from "../api"
import { ReceiptRepository } from "@/lib/server/receipt-repository"
import { createMemoryReceiptTable } from "@/lib/server/receipt-table"
import type { Op } from "@/lib/split/ops"
import type { Receipt } from "@/lib/types"
import { alex, bill, item, sam } from "@/test/fixtures"

const OWNER = "owner-device-1234"

/** A transport backed by the real repository, so client and server rules are exercised together. */
async function setup(options: { failures?: ApiError[]; waitForConnection?: () => Promise<void> } = {}) {
  const repo = new ReceiptRepository(createMemoryReceiptTable())
  const shared = await repo.share(
    bill({ people: [alex, sam], lineItems: [item("pizza", 2400), item("beer", 3000, { quantity: 3 })] }),
    OWNER
  )
  const failures = [...(options.failures ?? [])]
  const calls: Op[][] = []
  const transport: Transport = {
    async applyOps(id, ops) {
      calls.push(ops)
      const failure = failures.shift()
      if (failure) throw failure
      const result = await repo.applyOps(id, ops, { role: "guest" })
      if (!result) throw new ApiError("gone", 404, "not-found")
      if (!result.ok) throw new ApiError(result.error.message, 422, result.error.code)
      return { receipt: result.receipt, role: "guest" }
    },
    async getBill(id) {
      return { receipt: (await repo.get(id))!, role: "guest" }
    },
  }
  const onError = vi.fn()
  const onConfirmed = vi.fn()
  const sync = new BillSync({
    transport,
    access: { shareKey: shared.shareKey } satisfies Access,
    role: "guest",
    initial: shared,
    onError,
    onConfirmed,
    sleep: async () => {},
    waitForConnection: options.waitForConnection ?? (async () => {}),
    pendingStore: { load: () => [], save: () => {} },
  })
  return { repo, shared, sync, calls, onError, onConfirmed }
}

const claim = (itemId: string, personId: string, portions: number): Op => ({
  type: "item.claim",
  itemId,
  personId,
  portions,
})
const portionsOf = (r: Receipt, i: number) => r.lineItems[i].splitting?.portions

describe("BillSync", () => {
  it("shows a change immediately, before the server answers", async () => {
    const { sync } = await setup()
    const listener = vi.fn()
    sync.subscribe(listener)

    expect(sync.dispatch([claim("pizza", alex.id, 1)])).toEqual({ ok: true })
    expect(portionsOf(sync.getSnapshot().receipt, 0)).toEqual([{ personId: alex.id, portions: 1 }])
    expect(sync.getSnapshot().pendingCount).toBe(1)
    expect(listener).toHaveBeenCalled()

    await sync.flush()
    expect(sync.getSnapshot().pendingCount).toBe(0)
  })

  it("rejects invalid changes locally without sending anything", async () => {
    const { sync, calls } = await setup()
    const result = sync.dispatch([{ type: "person.add", person: { id: "x", name: "alex" } }])
    expect(result).toMatchObject({ ok: false, code: "duplicate-name" })
    expect(calls).toHaveLength(0)
  })

  it("sends queued operations one at a time, in order", async () => {
    const { sync, calls, repo, shared } = await setup()
    sync.dispatch([claim("beer", alex.id, 1)])
    sync.dispatch([claim("beer", alex.id, 2)])
    sync.dispatch([claim("beer", alex.id, 0)])
    await sync.flush()
    expect(calls.map((ops) => (ops[0] as { portions: number }).portions)).toEqual([1, 2, 0])
    expect(portionsOf((await repo.get(shared.id))!, 1)).toEqual([])
  })

  it("keeps a pending change visible when someone else's update arrives", async () => {
    const { sync, repo, shared } = await setup({ failures: [new ApiError("offline", 0, "offline")] })
    sync.dispatch([claim("pizza", alex.id, 1)])

    // Sam claims beer on another phone; realtime delivers it while ours is still pending.
    const other = await repo.applyOps(shared.id, [claim("beer", sam.id, 1)], { role: "guest" })
    if (!other?.ok) throw new Error("setup")
    sync.receive(other.receipt)

    const view = sync.getSnapshot().receipt
    expect(portionsOf(view, 0)).toEqual([{ personId: alex.id, portions: 1 }])
    expect(portionsOf(view, 1)).toEqual([{ personId: sam.id, portions: 1 }])

    await sync.flush()
    const final = (await repo.get(shared.id))!
    expect(portionsOf(final, 0)).toEqual([{ personId: alex.id, portions: 1 }])
    expect(portionsOf(final, 1)).toEqual([{ personId: sam.id, portions: 1 }])
  })

  it("retries temporary failures and succeeds without bothering the person", async () => {
    const { sync, onError, calls } = await setup({
      failures: [new ApiError("offline", 0, "offline"), new ApiError("busy", 503, "server")],
    })
    sync.dispatch([claim("pizza", alex.id, 1)])
    await sync.flush()
    expect(calls).toHaveLength(3)
    expect(onError).not.toHaveBeenCalled()
    expect(portionsOf(sync.getSnapshot().receipt, 0)).toEqual([{ personId: alex.id, portions: 1 }])
  })

  it("rolls back and explains when the server rejects a change", async () => {
    const { sync, onError, repo, shared } = await setup()
    // The owner finalises the bill before our claim reaches the server.
    await repo.applyOps(shared.id, [{ type: "bill.lock", locked: true }], { role: "owner" })
    sync.dispatch([claim("pizza", alex.id, 1)])
    await sync.flush()

    expect(onError).toHaveBeenCalledWith(expect.stringMatching(/finalised/))
    const snapshot = sync.getSnapshot()
    expect(snapshot.pendingCount).toBe(0)
    expect(portionsOf(snapshot.receipt, 0)).toEqual([])
    expect(snapshot.receipt.isSettled).toBe(true) // refreshed
  })

  it("gives up after repeated server trouble and says so", async () => {
    const busy = () => new ApiError("Server busy.", 503, "unavailable")
    const { sync, onError } = await setup({ failures: [busy(), busy(), busy(), busy()] })
    sync.dispatch([claim("pizza", alex.id, 1)])
    await sync.flush()
    expect(onError).toHaveBeenCalledWith(expect.stringMatching(/Couldn't save your change/))
    expect(portionsOf(sync.getSnapshot().receipt, 0)).toEqual([])
  })

  it("offline, keeps changes waiting (and says so) until there's a connection, then sends them", async () => {
    const offline = () => new ApiError("You seem to be offline.", 0, "offline")
    let reconnect: () => void = () => {}
    const waits: number[] = []
    // Each wait resolves only when we say the connection is back.
    const waitForConnection = () =>
      new Promise<void>((resolve) => {
        waits.push(1)
        reconnect = resolve
      })
    const { sync, onError, repo, shared } = await setup({ failures: [offline(), offline(), offline(), offline(), offline(), offline()], waitForConnection })
    sync.dispatch([claim("pizza", alex.id, 1)])
    await vi.waitFor(() => expect(sync.getSnapshot().offline).toBe(true))
    expect(sync.getSnapshot().pendingCount).toBe(1)
    expect(portionsOf(sync.getSnapshot().receipt, 0)).toEqual([{ personId: alex.id, portions: 1 }])
    for (let i = 0; i < 6; i++) {
      await vi.waitFor(() => expect(waits.length).toBe(i + 1))
      reconnect()
    }
    await sync.flush()
    expect(onError).not.toHaveBeenCalled()
    expect(sync.getSnapshot()).toMatchObject({ pendingCount: 0, offline: false })
    expect(portionsOf((await repo.get(shared.id))!, 0)).toEqual([{ personId: alex.id, portions: 1 }])
  })

  it("keeps queued changes on the device and sends them next time the bill opens", async () => {
    const saved = new Map<string, Op[][]>()
    const store = { load: (id: string) => saved.get(id) ?? [], save: (id: string, q: Op[][]) => void saved.set(id, q) }
    const { repo, shared } = await setup()
    saved.set(shared.id, [[claim("pizza", sam.id, 1)]])
    const transport: Transport = {
      applyOps: async (id, ops) => {
        const result = await repo.applyOps(id, ops, { role: "guest" })
        if (!result || !result.ok) throw new ApiError("no", 422, "invalid")
        return { receipt: result.receipt, role: "guest" }
      },
      getBill: async (id) => ({ receipt: (await repo.get(id))!, role: "guest" }),
    }
    const sync = new BillSync({ transport, access: { shareKey: shared.shareKey }, role: "guest", initial: shared, pendingStore: store, sleep: async () => {} })
    expect(sync.getSnapshot().pendingCount).toBe(1)
    await sync.flush()
    expect(portionsOf((await repo.get(shared.id))!, 0)).toEqual([{ personId: sam.id, portions: 1 }])
    expect(saved.get(shared.id)).toEqual([])
  })

  it("ignores stale updates that arrive out of order", async () => {
    const { sync, shared } = await setup()
    sync.receive({ ...shared, billName: "newer", lastSyncedAt: "2030-01-01T00:00:00.000Z" })
    sync.receive({ ...shared, billName: "older", lastSyncedAt: "2029-01-01T00:00:00.000Z" })
    expect(sync.getSnapshot().receipt.billName).toBe("newer")
  })

  it("doesn't step back to its own older response when a newer realtime update already arrived", async () => {
    const { sync, repo, shared } = await setup()
    sync.dispatch([claim("pizza", alex.id, 1)])
    // Before our response is processed, a later write (which includes ours) is delivered.
    const later = { ...shared, billName: "later", lastSyncedAt: "2999-01-01T00:00:00.000Z" }
    sync.receive(later)
    await sync.flush()
    expect(sync.getSnapshot().receipt.billName).toBe("later")
    expect(await repo.get(shared.id)).toBeTruthy()
  })

  it("ignores updates for a different bill", async () => {
    const { sync, shared } = await setup()
    sync.receive({ ...shared, id: "other", billName: "nope" })
    expect(sync.getSnapshot().receipt.billName).toBe(shared.billName)
  })

  it("reports confirmed states so the device cache stays current", async () => {
    const { sync, onConfirmed } = await setup()
    sync.dispatch([claim("pizza", alex.id, 1)])
    await sync.flush()
    expect(onConfirmed).toHaveBeenCalledWith(expect.objectContaining({ id: sync.id }))
  })

  it("returns a stable snapshot object between changes", async () => {
    const { sync } = await setup()
    expect(sync.getSnapshot()).toBe(sync.getSnapshot())
  })
})
