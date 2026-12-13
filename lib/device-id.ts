import { customAlphabet } from "nanoid"

const DEVICE_ID_KEY = "bill_split_device_id"
const nanoid = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", 24)

/**
 * This device's id. The device that creates a bill owns it. Returns undefined during
 * server rendering — never a shared placeholder, which would make every SSR request the
 * same "owner".
 */
export function getDeviceId(): string | undefined {
  if (typeof window === "undefined") return undefined
  try {
    let deviceId = localStorage.getItem(DEVICE_ID_KEY)
    if (!deviceId) {
      deviceId = nanoid()
      localStorage.setItem(DEVICE_ID_KEY, deviceId)
    }
    return deviceId
  } catch {
    return undefined
  }
}
