import type { Receipt } from "@/lib/types"
import type { Role } from "@/lib/split/ops"
import { isValidToken } from "@/lib/id"

export const DEVICE_HEADER = "X-Device-ID"
export const SHARE_KEY_HEADER = "X-Share-Key"

export type Credentials = { deviceId?: string; shareKey?: string }

export function readCredentials(headers: Headers): Credentials {
  const deviceId = headers.get(DEVICE_HEADER)
  const shareKey = headers.get(SHARE_KEY_HEADER)
  return {
    ...(isValidToken(deviceId) ? { deviceId } : {}),
    ...(isValidToken(shareKey) ? { shareKey } : {}),
  }
}

/**
 * The device that created a bill is its owner — even when it opens the share link.
 * Anyone else holding the current share key is a guest. Everyone else gets nothing.
 */
export function roleFor(receipt: Receipt, credentials: Credentials): Role | null {
  if (credentials.deviceId && receipt.ownerId && credentials.deviceId === receipt.ownerId) return "owner"
  if (credentials.shareKey && receipt.shareKey && credentials.shareKey === receipt.shareKey) return "guest"
  return null
}

/** What a client may see. Guests never see the owner's device id. */
export function presentReceipt(receipt: Receipt, role: Role): Receipt {
  if (role === "owner") return receipt
  const { ownerId: _ownerId, deviceId: _deviceId, ...rest } = receipt
  return rest as Receipt
}
