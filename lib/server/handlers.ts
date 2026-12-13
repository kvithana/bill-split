import { z } from "zod"
import { ReceiptSchema, type Receipt } from "@/lib/types"
import { normalizeReceipt } from "@/lib/split/normalize"
import { OpSchema, type Role } from "@/lib/split/ops"
import { isValidToken } from "@/lib/id"
import { ConflictError, receipts as defaultRepo, type ReceiptRepository } from "./receipt-repository"
import { presentReceipt, readCredentials, roleFor } from "./auth"

/**
 * Route logic lives here, separate from the Next.js route files, so it can be tested with
 * plain Request objects against an in-memory repository.
 */

export type ApiErrorBody = { success: false; error: string; code: string }
export type BillResponse = { success: true; receipt: Receipt; role: Role }

const MAX_BODY_BYTES = 256 * 1024

const json = (body: unknown, status = 200) => Response.json(body, { status })
const error = (status: number, code: string, message: string) =>
  json({ success: false, error: message, code } satisfies ApiErrorBody, status)

const STATUS_FOR_OP_ERROR: Record<string, number> = {
  locked: 423,
  forbidden: 403,
  "not-found": 404,
  "duplicate-name": 409,
  invalid: 422,
  "exceeds-total": 422,
}

async function readJson(request: Request): Promise<unknown> {
  const text = await request.text()
  if (text.length > MAX_BODY_BYTES) throw new RangeError("Request too large")
  return text ? JSON.parse(text) : {}
}

async function guard(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run()
  } catch (e) {
    if (e instanceof ConflictError) return error(409, "conflict", e.message)
    if (e instanceof SyntaxError) return error(400, "bad-json", "That request wasn't valid JSON.")
    if (e instanceof RangeError) return error(413, "too-large", "That request is too large.")
    console.error("[api] unexpected error", e)
    return error(500, "server", "Something went wrong on our side. Please try again.")
  }
}

type Loaded = { receipt: Receipt; role: Role } | { response: Response }

async function loadWithRole(repo: ReceiptRepository, request: Request, id: string): Promise<Loaded> {
  const credentials = readCredentials(request.headers)
  if (!credentials.deviceId && !credentials.shareKey) {
    return { response: error(401, "unauthorized", "This link is missing its access key.") }
  }
  const receipt = await repo.get(id)
  const role = receipt ? roleFor(receipt, credentials) : null
  // Same answer for "doesn't exist" and "no access" so ids can't be probed.
  if (!receipt || !role) {
    return { response: error(404, "not-found", "This bill doesn't exist, or the link has been reset.") }
  }
  return { receipt, role }
}

/** GET /api/receipts — bills this device owns or created. */
export function listBills(request: Request, repo = defaultRepo) {
  return guard(async () => {
    const { deviceId } = readCredentials(request.headers)
    if (!deviceId) return error(400, "unauthorized", "Missing device id.")
    const list = await repo.listByDevice(deviceId)
    return json({ success: true, receipts: list.map((r) => presentReceipt(r, r.ownerId === deviceId ? "owner" : "guest")) })
  })
}

/** POST /api/receipts — upload a device-only bill so it can be shared. */
export function shareBill(request: Request, repo = defaultRepo) {
  return guard(async () => {
    const { deviceId } = readCredentials(request.headers)
    if (!deviceId) return error(400, "unauthorized", "Missing device id.")
    const body = (await readJson(request)) as { receipt?: unknown }
    if (!body || typeof body.receipt !== "object" || body.receipt === null) {
      return error(422, "invalid", "No bill was sent.")
    }
    const parsed = ReceiptSchema.safeParse(normalizeReceipt(body.receipt as Receipt))
    if (!parsed.success) return error(422, "invalid", "That bill couldn't be read.")
    if (!isValidToken(parsed.data.id)) return error(422, "invalid", "That bill has an invalid id.")

    const saved = await repo.share(parsed.data, deviceId)
    return json({ success: true, receipt: saved, role: "owner" } satisfies BillResponse)
  })
}

/** GET /api/receipts/:id */
export function getBill(request: Request, id: string, repo = defaultRepo) {
  return guard(async () => {
    const loaded = await loadWithRole(repo, request, id)
    if ("response" in loaded) return loaded.response
    return json({ success: true, receipt: presentReceipt(loaded.receipt, loaded.role), role: loaded.role } satisfies BillResponse)
  })
}

/** GET /api/share/:key — open a bill from its share link. */
export function getSharedBill(request: Request, shareKey: string, repo = defaultRepo) {
  return guard(async () => {
    if (!isValidToken(shareKey)) return error(404, "not-found", "This link isn't valid.")
    const receipt = await repo.getByShareKey(shareKey)
    if (!receipt) return error(404, "not-found", "This link has been reset or the bill was deleted.")
    const { deviceId } = readCredentials(request.headers)
    const role = roleFor(receipt, { deviceId, shareKey })!
    return json({ success: true, receipt: presentReceipt(receipt, role), role } satisfies BillResponse)
  })
}

const OpsBody = z.object({ ops: z.array(OpSchema).min(1).max(50) })

/** POST /api/receipts/:id/ops — apply changes. */
export function applyBillOps(request: Request, id: string, repo = defaultRepo) {
  return guard(async () => {
    const loaded = await loadWithRole(repo, request, id)
    if ("response" in loaded) return loaded.response
    const parsed = OpsBody.safeParse(await readJson(request))
    if (!parsed.success) return error(422, "invalid", "That change couldn't be understood.")

    const result = await repo.applyOps(id, parsed.data.ops, { role: loaded.role })
    if (!result) return error(404, "not-found", "This bill was deleted.")
    if (!result.ok) return error(STATUS_FOR_OP_ERROR[result.error.code] ?? 422, result.error.code, result.error.message)
    return json({ success: true, receipt: presentReceipt(result.receipt, loaded.role), role: loaded.role } satisfies BillResponse)
  })
}

/** POST /api/receipts/:id/share — owner resets the share link. */
export function resetShareLink(request: Request, id: string, repo = defaultRepo) {
  return guard(async () => {
    const loaded = await loadWithRole(repo, request, id)
    if ("response" in loaded) return loaded.response
    if (loaded.role !== "owner") return error(403, "forbidden", "Only the person who created this bill can reset its link.")
    const receipt = await repo.rotateShareKey(id)
    return json({ success: true, receipt, role: "owner" } satisfies BillResponse)
  })
}

/** DELETE /api/receipts/:id — owner only. */
export function deleteBill(request: Request, id: string, repo = defaultRepo) {
  return guard(async () => {
    const { deviceId } = readCredentials(request.headers)
    if (!deviceId) return error(401, "unauthorized", "Missing device id.")
    const deleted = await repo.delete(id, deviceId)
    if (!deleted) return error(404, "not-found", "Bill not found.")
    return json({ success: true })
  })
}

/** Endpoints used by app versions before the rewrite. Tell those tabs to reload. */
export function outdatedClient() {
  return error(426, "outdated", "Split // it has been updated — refresh the page to keep going.")
}
