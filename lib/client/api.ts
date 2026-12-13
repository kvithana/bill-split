import type { Receipt } from "@/lib/types"
import type { Op, Role } from "@/lib/split/ops"

export type Access = { deviceId?: string; shareKey?: string }

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string
  ) {
    super(message)
    this.name = "ApiError"
  }

  /** The request never reached the server, or the server fell over: worth retrying. */
  get isTransient(): boolean {
    return this.status === 0 || this.status === 409 || this.status >= 500
  }
}

export type BillPayload = { receipt: Receipt; role: Role }

function headersFor(access: Access): HeadersInit {
  return {
    "Content-Type": "application/json",
    ...(access.deviceId ? { "X-Device-ID": access.deviceId } : {}),
    ...(access.shareKey ? { "X-Share-Key": access.shareKey } : {}),
  }
}

async function call<T>(url: string, init: RequestInit & { access: Access }): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, { ...init, headers: headersFor(init.access) })
  } catch {
    throw new ApiError("You seem to be offline. Check your connection and try again.", 0, "offline")
  }
  const body = (await response.json().catch(() => ({}))) as { error?: string; code?: string } & T
  if (!response.ok) {
    throw new ApiError(
      body.error ?? `Something went wrong (${response.status}).`,
      response.status,
      body.code ?? "unknown"
    )
  }
  return body
}

export const api = {
  getBill: (id: string, access: Access) =>
    call<BillPayload>(`/api/receipts/${encodeURIComponent(id)}`, { method: "GET", access }),

  getSharedBill: (shareKey: string, access: Access) =>
    call<BillPayload>(`/api/share/${encodeURIComponent(shareKey)}`, { method: "GET", access }),

  applyOps: (id: string, ops: Op[], access: Access) =>
    call<BillPayload>(`/api/receipts/${encodeURIComponent(id)}/ops`, {
      method: "POST",
      access,
      body: JSON.stringify({ ops }),
    }),

  share: (receipt: Receipt, access: Access) =>
    call<BillPayload>("/api/receipts", { method: "POST", access, body: JSON.stringify({ receipt }) }),

  resetShareLink: (id: string, access: Access) =>
    call<BillPayload>(`/api/receipts/${encodeURIComponent(id)}/share`, { method: "POST", access }),

  deleteBill: (id: string, access: Access) =>
    call<{ success: true }>(`/api/receipts/${encodeURIComponent(id)}`, { method: "DELETE", access }),
}

export function shareUrl(shareKey: string, options: { origin?: string; as?: string } = {}): string {
  const origin = options.origin ?? (typeof window !== "undefined" ? window.location.origin : "")
  const query = options.as ? `?as=${encodeURIComponent(options.as)}` : ""
  return `${origin}/s/${shareKey}${query}`
}
