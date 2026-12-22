/**
 * Realtime only says "this bill changed". It never carries the bill: anyone with the public
 * key can listen, so clients refetch through the API, which checks their access.
 */
export const BILL_CHANGED = "changed"
export const billChannel = (id: string) => `receipt:${id}`
