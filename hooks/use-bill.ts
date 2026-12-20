"use client"

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import type { Receipt } from "@/lib/types"
import { useReceiptStore, useStoreHydrated } from "@/data/state"
import { api, ApiError, type Access } from "@/lib/client/api"
import { BillSync, type DispatchResult, type SyncSnapshot } from "@/lib/client/bill-sync"
import { applyOps, type Op, type Role } from "@/lib/split/ops"
import { getDeviceId } from "@/lib/device-id"
import { fromRow, type ReceiptRow } from "@/lib/receipt/row-mapper"
import { getSupabaseBrowserClient } from "@/lib/supabase/browser-client"

/**
 * One hook for every bill screen. Hides where the bill lives:
 *  - device-only bills are read from and written to localStorage,
 *  - shared bills go through BillSync (optimistic, queued, realtime).
 * Sharing a device-only bill uploads it and the hook switches over seamlessly.
 */

export type BillSource = { kind: "device"; id: string } | { kind: "link"; shareKey: string }

export type UseBill =
  | { status: "loading" }
  | { status: "missing"; message: string }
  | {
      status: "ready"
      receipt: Receipt
      role: Role
      isShared: boolean
      isLive: boolean
      pendingCount: number
      /** Changes are waiting for a connection. */
      offline: boolean
      dispatch: (...ops: Op[]) => DispatchResult
      /** Make sure the bill is in the cloud; returns its share key. */
      share: () => Promise<string>
      resetShareLink: () => Promise<string>
      refresh: () => Promise<void>
    }

type Seed = { receipt: Receipt; role: Role; access: Access }

const noopSubscribe = () => () => {}
const nullSnapshot = () => null

function useSyncSnapshot(sync: BillSync | null): SyncSnapshot | null {
  return useSyncExternalStore(
    sync?.subscribe ?? noopSubscribe,
    sync?.getSnapshot ?? nullSnapshot,
    nullSnapshot
  )
}

export function useBill(source: BillSource, options: { onError?: (message: string) => void } = {}): UseBill {
  const hydrated = useStoreHydrated()
  const [deviceId, setDeviceId] = useState<string>()
  useEffect(() => setDeviceId(getDeviceId()), [])

  const onErrorRef = useRef(options.onError)
  onErrorRef.current = options.onError
  const reportError = useCallback((message: string) => onErrorRef.current?.(message), [])

  const putReceipt = useReceiptStore((s) => s.putReceipt)
  const stored = useReceiptStore((s) =>
    source.kind === "device"
      ? s.receipts[source.id]
      : Object.values(s.receipts).find((r) => r.shareKey === source.shareKey)
  )

  const [seed, setSeed] = useState<Seed | null>(null)
  const [missing, setMissing] = useState<string | null>(null)

  // ---- Work out where the bill lives -------------------------------------------------
  const sourceKey = source.kind === "device" ? `d:${source.id}` : `l:${source.shareKey}`
  const isLocalOnly = source.kind === "device" && !!stored && !stored.isShared

  useEffect(() => {
    if (!hydrated || !deviceId || isLocalOnly) return
    let cancelled = false
    setMissing(null)

    // Show the cached copy straight away; fetch the latest behind it.
    if (stored?.isShared && !seed) {
      const role: Role = stored.ownerId === deviceId ? "owner" : "guest"
      setSeed({
        receipt: stored,
        role,
        access: role === "owner" ? { deviceId } : { deviceId, shareKey: stored.shareKey },
      })
    }

    const load =
      source.kind === "link"
        ? api.getSharedBill(source.shareKey, { deviceId })
        : api.getBill(source.id, { deviceId, shareKey: stored?.shareKey })

    load
      .then(({ receipt, role }) => {
        if (cancelled) return
        const access: Access =
          role === "owner" ? { deviceId } : { deviceId, shareKey: source.kind === "link" ? source.shareKey : receipt.shareKey }
        putReceipt(receipt)
        setSeed((current) => (current && current.receipt.id === receipt.id && current.role === role ? current : { receipt, role, access }))
      })
      .catch((error: unknown) => {
        if (cancelled) return
        if (error instanceof ApiError && error.status === 404) {
          setMissing(error.message)
        } else if (!stored) {
          setMissing(error instanceof Error ? error.message : "Couldn't load this bill.")
        }
        // Otherwise keep showing the cached copy; realtime / refocus will catch up.
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the source or mode changes
  }, [hydrated, deviceId, sourceKey, isLocalOnly, stored?.isShared])

  // ---- Shared bills: one BillSync per bill + role --------------------------------------
  const [sync, setSync] = useState<BillSync | null>(null)
  const syncKey = seed ? `${seed.receipt.id}:${seed.role}:${seed.access.shareKey ?? ""}` : null

  useEffect(() => {
    if (!seed) return
    const instance = new BillSync({
      transport: api,
      access: seed.access,
      role: seed.role,
      initial: seed.receipt,
      onError: reportError,
      onConfirmed: putReceipt,
    })
    setSync(instance)
    return () => {
      instance.dispose()
      setSync((current) => (current === instance ? null : current))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recreate only when identity changes
  }, [syncKey])

  const snapshot = useSyncSnapshot(sync)

  // Realtime: other people's changes arrive without a refresh.
  const [isLive, setIsLive] = useState(false)
  useEffect(() => {
    if (!sync) return
    let channel: ReturnType<ReturnType<typeof getSupabaseBrowserClient>["channel"]> | null = null
    const client = (() => {
      try {
        return getSupabaseBrowserClient()
      } catch {
        return null
      }
    })()
    if (client) {
      channel = client
        .channel(`receipt:${sync.id}`)
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "receipts", filter: `id=eq.${sync.id}` },
          (payload: { new: unknown }) => sync.receive(fromRow(payload.new as ReceiptRow))
        )
        .subscribe((status: string) => setIsLive(status === "SUBSCRIBED"))
    }

    // Catch up after the phone was locked or the tab was in the background.
    const onVisible = () => {
      if (document.visibilityState === "visible") void sync.refresh()
    }
    document.addEventListener("visibilitychange", onVisible)
    window.addEventListener("online", onVisible)
    return () => {
      document.removeEventListener("visibilitychange", onVisible)
      window.removeEventListener("online", onVisible)
      if (client && channel) void client.removeChannel(channel)
      setIsLive(false)
    }
  }, [sync])

  // ---- Actions -------------------------------------------------------------------------
  const localDispatch = useCallback(
    (...ops: Op[]): DispatchResult => {
      if (!stored) return { ok: false, error: "This bill is no longer on this device.", code: "not-found" }
      const result = applyOps(stored, ops, { role: "owner", now: new Date().toISOString() })
      if (!result.ok) return { ok: false, error: result.error.message, code: result.error.code }
      putReceipt(result.receipt)
      return { ok: true }
    },
    [stored, putReceipt]
  )

  const syncDispatch = useCallback(
    (...ops: Op[]): DispatchResult => (sync ? sync.dispatch(ops) : { ok: false, error: "Still loading…", code: "loading" }),
    [sync]
  )

  const share = useCallback(async (): Promise<string> => {
    if (isLocalOnly && stored) {
      const { receipt } = await api.share(stored, { deviceId: deviceId ?? getDeviceId() })
      putReceipt(receipt)
      setSeed({ receipt, role: "owner", access: { deviceId: deviceId ?? getDeviceId() } })
      return receipt.shareKey!
    }
    const key = snapshot?.receipt.shareKey ?? (source.kind === "link" ? source.shareKey : undefined)
    if (!key) throw new Error("This bill hasn't been shared yet.")
    return key
  }, [isLocalOnly, stored, deviceId, putReceipt, snapshot, source])

  const resetShareLink = useCallback(async (): Promise<string> => {
    if (!sync) throw new Error("Share the bill first.")
    const { receipt } = await api.resetShareLink(sync.id, { deviceId })
    sync.receive(receipt, "owner")
    putReceipt(receipt)
    return receipt.shareKey!
  }, [sync, deviceId, putReceipt])

  const refresh = useCallback(async () => {
    await sync?.refresh()
  }, [sync])

  return useMemo<UseBill>(() => {
    if (isLocalOnly && stored) {
      return {
        status: "ready",
        receipt: stored,
        role: "owner",
        isShared: false,
        isLive: false,
        pendingCount: 0,
        offline: false,
        dispatch: localDispatch,
        share,
        resetShareLink,
        refresh,
      }
    }
    if (snapshot) {
      return {
        status: "ready",
        receipt: snapshot.receipt,
        role: snapshot.role,
        isShared: true,
        isLive,
        pendingCount: snapshot.pendingCount,
        offline: snapshot.offline,
        dispatch: syncDispatch,
        share,
        resetShareLink,
        refresh,
      }
    }
    if (missing) return { status: "missing", message: missing }
    return { status: "loading" }
  }, [isLocalOnly, stored, snapshot, isLive, missing, localDispatch, syncDispatch, share, resetShareLink, refresh])
}
