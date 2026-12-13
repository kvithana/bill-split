// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest"
import {
  applyBillOps,
  deleteBill,
  getBill,
  getSharedBill,
  listBills,
  outdatedClient,
  resetShareLink,
  shareBill,
} from "../handlers"
import { ReceiptRepository } from "../receipt-repository"
import { createMemoryReceiptTable } from "../receipt-table"
import type { Op } from "@/lib/split/ops"
import type { Receipt } from "@/lib/types"
import { alex, bill, item, sam } from "@/test/fixtures"

const OWNER = "owner-device-1234"
const STRANGER = "stranger-device-5678"

let repo: ReceiptRepository
let shared: Receipt

function request(headers: Record<string, string> = {}, body?: unknown) {
  return new Request("http://test.local/api", {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  })
}

const asOwner = (body?: unknown) => request({ "X-Device-ID": OWNER }, body)
const asGuest = (body?: unknown) => request({ "X-Share-Key": shared.shareKey!, "X-Device-ID": STRANGER }, body)
const ops = (...list: Op[]) => ({ ops: list })

beforeEach(async () => {
  repo = new ReceiptRepository(createMemoryReceiptTable(), () => "2026-12-13T09:00:00.000Z")
  const res = await shareBill(
    asOwner({ receipt: bill({ id: "bill-abc-123", people: [alex, sam], lineItems: [item("pizza", 2400)] }) }),
    repo
  )
  shared = (await res.json()).receipt
})

describe("POST /api/receipts (share)", () => {
  it("creates the cloud copy and returns it with the owner role", async () => {
    expect(shared.shareKey).toBeTruthy()
    expect(shared.isShared).toBe(true)
  })

  it("requires a device id and a bill", async () => {
    expect((await shareBill(request({}, { receipt: bill() }), repo)).status).toBe(400)
    expect((await shareBill(asOwner({}), repo)).status).toBe(422)
    expect((await shareBill(asOwner("{nope"), repo)).status).toBe(400)
  })

  it("normalizes legacy client bills instead of rejecting them", async () => {
    const res = await shareBill(
      asOwner({
        receipt: {
          ...bill({ id: "legacy-bill-77" }),
          lineItems: [{ id: "x", name: "X", quantity: 1, totalPriceInCents: 100, splitting: { portions: [{ personId: "ghost", portions: 0.5 }] } }],
        },
      }),
      repo
    )
    expect(res.status).toBe(200)
  })

  it("rejects oversize bodies", async () => {
    expect((await shareBill(asOwner("x".repeat(300 * 1024)), repo)).status).toBe(413)
  })
})

describe("GET /api/receipts/:id", () => {
  it("lets the owner and guests with the key in, and tells the client its role", async () => {
    expect(await (await getBill(asOwner(), shared.id, repo)).json()).toMatchObject({ role: "owner" })
    const guest = await (await getBill(asGuest(), shared.id, repo)).json()
    expect(guest.role).toBe("guest")
    expect(guest.receipt.ownerId).toBeUndefined()
  })

  it("answers 404 for a wrong key, the same as for a missing bill", async () => {
    const wrongKey = await getBill(request({ "X-Share-Key": "wrong-key-123456" }), shared.id, repo)
    const missing = await getBill(asOwner(), "missing-bill", repo)
    expect(wrongKey.status).toBe(404)
    expect(missing.status).toBe(404)
    expect((await wrongKey.json()).error).toBe((await missing.json()).error)
  })

  it("401s without any credentials and ignores malformed headers", async () => {
    expect((await getBill(request(), shared.id, repo)).status).toBe(401)
    expect((await getBill(request({ "X-Device-ID": "a,b)or(x" }), shared.id, repo)).status).toBe(401)
  })
})

describe("GET /api/share/:key", () => {
  it("opens the bill from its link", async () => {
    const res = await getSharedBill(request(), shared.shareKey!, repo)
    expect(await res.json()).toMatchObject({ role: "guest", receipt: { id: shared.id } })
  })

  it("recognises the owner opening their own link", async () => {
    const res = await getSharedBill(asOwner(), shared.shareKey!, repo)
    expect((await res.json()).role).toBe("owner")
  })

  it("404s for unknown or malformed keys", async () => {
    expect((await getSharedBill(request(), "unknown-key-0000", repo)).status).toBe(404)
    expect((await getSharedBill(request(), "../etc", repo)).status).toBe(404)
  })
})

describe("POST /api/receipts/:id/ops", () => {
  it("applies a guest claim", async () => {
    const res = await applyBillOps(asGuest(ops({ type: "item.claim", itemId: "pizza", personId: alex.id, portions: 1 })), shared.id, repo)
    expect(res.status).toBe(200)
    expect((await res.json()).receipt.lineItems[0].splitting.portions).toEqual([{ personId: alex.id, portions: 1 }])
  })

  it("maps rule failures to clear status codes", async () => {
    expect((await applyBillOps(asGuest(ops({ type: "bill.lock", locked: true })), shared.id, repo)).status).toBe(403)
    expect((await applyBillOps(asGuest(ops({ type: "person.add", person: { id: "x", name: "alex" } })), shared.id, repo)).status).toBe(409)
    await applyBillOps(asOwner(ops({ type: "bill.lock", locked: true })), shared.id, repo)
    const locked = await applyBillOps(asGuest(ops({ type: "item.claim", itemId: "pizza", personId: alex.id, portions: 1 })), shared.id, repo)
    expect(locked.status).toBe(423)
    expect((await locked.json()).code).toBe("locked")
  })

  it("rejects malformed ops", async () => {
    expect((await applyBillOps(asGuest({ ops: [] }), shared.id, repo)).status).toBe(422)
    expect((await applyBillOps(asGuest({ ops: [{ type: "share.steal" }] }), shared.id, repo)).status).toBe(422)
  })

  it("a guest can no longer change the share key (previously possible via PUT)", async () => {
    const res = await applyBillOps(asGuest({ ops: [{ type: "bill.update", shareKey: "mine" }] }), shared.id, repo)
    expect(res.status).toBe(403)
    expect((await repo.get(shared.id))?.shareKey).toBe(shared.shareKey)
  })
})

describe("POST /api/receipts/:id/share (reset link)", () => {
  it("lets only the owner reset the link", async () => {
    expect((await resetShareLink(asGuest(), shared.id, repo)).status).toBe(403)
    const res = await resetShareLink(asOwner(), shared.id, repo)
    const { receipt } = await res.json()
    expect(receipt.shareKey).not.toBe(shared.shareKey)
    expect((await getBill(asGuest(), shared.id, repo)).status).toBe(404)
  })
})

describe("GET /api/receipts and DELETE", () => {
  it("lists the device's bills", async () => {
    const { receipts } = await (await listBills(asOwner(), repo)).json()
    expect(receipts.map((r: Receipt) => r.id)).toEqual([shared.id])
    expect((await listBills(request(), repo)).status).toBe(400)
  })

  it("only deletes for the owner", async () => {
    expect((await deleteBill(request({ "X-Device-ID": STRANGER }), shared.id, repo)).status).toBe(404)
    expect((await deleteBill(asOwner(), shared.id, repo)).status).toBe(200)
    expect(await repo.get(shared.id)).toBeNull()
  })
})

describe("legacy endpoints", () => {
  it("ask outdated tabs to refresh", async () => {
    const res = outdatedClient()
    expect(res.status).toBe(426)
    expect((await res.json()).error).toMatch(/refresh/)
  })
})
