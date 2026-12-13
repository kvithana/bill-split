import type { Receipt } from "@/lib/types"
import { applyOps, type Op, type Role } from "@/lib/split/ops"
import { ApiError, type Access, type BillPayload } from "./api"

/**
 * Keeps a shared bill in sync for one device.
 *
 *   confirmed  — the last bill the server told us about
 *   pending    — operations this device has made that the server hasn't confirmed yet
 *   view       — confirmed with pending applied on top: what the person sees
 *
 * Changes show instantly; operations are sent one at a time in order. Temporary failures
 * (offline, server busy) are retried with backoff. If the server rejects an operation the
 * change is rolled back, the reason is reported, and the bill is refreshed. Updates from
 * other people (realtime or refetch) replace `confirmed` and pending changes are replayed
 * on top, so nobody's in-flight edit flickers away.
 */

export type Transport = {
  applyOps(id: string, ops: Op[], access: Access): Promise<BillPayload>
  getBill(id: string, access: Access): Promise<BillPayload>
}

export type SyncSnapshot = {
  receipt: Receipt
  role: Role
  pendingCount: number
}

export type DispatchResult = { ok: true } | { ok: false; error: string; code: string }

type Pending = { ops: Op[]; attempts: number }

export type BillSyncOptions = {
  transport: Transport
  access: Access
  role: Role
  initial: Receipt
  onError?: (message: string) => void
  onConfirmed?: (receipt: Receipt) => void
  now?: () => string
  sleep?: (ms: number) => Promise<void>
  maxAttempts?: number
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export class BillSync {
  private confirmed: Receipt
  private role: Role
  private pending: Pending[] = []
  private snapshot: SyncSnapshot
  private listeners = new Set<() => void>()
  private running: Promise<void> | null = null
  private disposed = false

  constructor(private readonly options: BillSyncOptions) {
    this.confirmed = options.initial
    this.role = options.role
    this.snapshot = this.buildSnapshot()
  }

  get id(): string {
    return this.confirmed.id
  }

  getSnapshot = (): SyncSnapshot => this.snapshot

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Apply operations now and queue them for the server. Rejected locally → nothing changes. */
  dispatch(ops: Op[]): DispatchResult {
    if (ops.length === 0) return { ok: true }
    const check = applyOps(this.snapshot.receipt, ops, this.ctx())
    if (!check.ok) return { ok: false, error: check.error.message, code: check.error.code }
    this.pending.push({ ops, attempts: 0 })
    this.publish()
    void this.drain()
    return { ok: true }
  }

  /** A newer bill arrived from elsewhere (realtime, refetch, another request). */
  receive(remote: Receipt, role?: Role): void {
    if (remote.id !== this.confirmed.id || this.isStale(remote)) return
    this.confirmed = remote
    if (role) this.role = role
    this.options.onConfirmed?.(remote)
    this.publish()
  }

  async refresh(): Promise<void> {
    try {
      const payload = await this.options.transport.getBill(this.confirmed.id, this.options.access)
      this.receive(payload.receipt, payload.role)
    } catch (error) {
      if (error instanceof ApiError && !error.isTransient) this.options.onError?.(error.message)
    }
  }

  /** Resolves once every queued operation has been sent (or given up on). */
  async flush(): Promise<void> {
    while (this.running) await this.running
  }

  dispose(): void {
    this.disposed = true
    this.listeners.clear()
  }

  private ctx() {
    return { role: this.role, now: this.options.now?.() ?? new Date().toISOString() }
  }

  private isStale(remote: Receipt): boolean {
    const mine = this.confirmed.lastSyncedAt
    return Boolean(mine && remote.lastSyncedAt && remote.lastSyncedAt < mine)
  }

  private buildSnapshot(): SyncSnapshot {
    let view = this.confirmed
    for (const entry of this.pending) {
      const result = applyOps(view, entry.ops, this.ctx())
      // An op that no longer applies (say, its item was deleted) is skipped in the view;
      // the server will reject it and we'll report why.
      if (result.ok) view = result.receipt
    }
    return { receipt: view, role: this.role, pendingCount: this.pending.length }
  }

  private publish() {
    if (this.disposed) return
    this.snapshot = this.buildSnapshot()
    for (const listener of this.listeners) listener()
  }

  private drain(): Promise<void> {
    if (!this.running) {
      this.running = this.run().finally(() => {
        this.running = null
      })
    }
    return this.running
  }

  private async run(): Promise<void> {
    const sleep = this.options.sleep ?? defaultSleep
    const maxAttempts = this.options.maxAttempts ?? 4

    while (this.pending.length > 0 && !this.disposed) {
      const entry = this.pending[0]
      try {
        const payload = await this.options.transport.applyOps(this.confirmed.id, entry.ops, this.options.access)
        this.pending.shift()
        this.role = payload.role
        // Writes are serialised by compare-and-swap, so a newer realtime update we already
        // have includes this write — keep it rather than stepping back.
        if (!this.isStale(payload.receipt)) {
          this.confirmed = payload.receipt
          this.options.onConfirmed?.(payload.receipt)
        }
        this.publish()
      } catch (error) {
        const apiError =
          error instanceof ApiError ? error : new ApiError("Couldn't save that change.", 0, "unknown")
        entry.attempts++
        if (apiError.isTransient && entry.attempts < maxAttempts) {
          await sleep(300 * 2 ** (entry.attempts - 1))
          continue
        }
        this.pending.shift()
        this.publish()
        this.options.onError?.(
          apiError.isTransient ? `Couldn't save your change — ${apiError.message}` : apiError.message
        )
        await this.refresh()
      }
    }
  }
}
