import { z } from "zod"
import type { Receipt, ReceiptAdjustment, ReceiptLineItem } from "@/lib/types"
import { computeSplit, personTotal } from "./engine"
import {
  findPersonByName,
  normalizeAdjustment,
  normalizeLineItem,
  normalizeReceipt,
} from "./normalize"

/**
 * Every change to a bill is an operation. The same pure reducer runs in three places:
 *  - on the device, to show the change instantly (and for bills that never left the device),
 *  - on the server, against the latest stored bill, inside a compare-and-swap retry loop,
 *  - in tests.
 *
 * Operations are small and absolute ("Alex has 2 of item X", not "toggle"), so when two
 * people claim items at the same time both changes land instead of one being rejected.
 */

const id = z.string().min(1).max(64)
const name = z.string().max(60)
const cents = z.number().int().min(-100_000_000).max(100_000_000)

const PortionInput = z.object({ personId: id, portions: z.number().int().positive().max(1000) })
const AmountInput = z.object({ personId: id, amountInCents: cents })

export const ItemSplittingInput = z.discriminatedUnion("method", [
  z.object({ method: z.literal("units"), portions: z.array(PortionInput) }),
  z.object({ method: z.literal("shares"), portions: z.array(PortionInput) }),
  z.object({ method: z.literal("exact"), amounts: z.array(AmountInput) }),
])

export const AdjustmentSplittingInput = z.discriminatedUnion("method", [
  z.object({ method: z.literal("proportional") }),
  z.object({ method: z.literal("equal") }),
  z.object({ method: z.literal("shares"), portions: z.array(PortionInput) }),
  z.object({ method: z.literal("exact"), amounts: z.array(AmountInput) }),
])

const currencyCode = z.string().regex(/^[A-Z]{3}$/)

export const OpSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("person.add"), person: z.object({ id, name }) }),
  z.object({ type: z.literal("person.rename"), personId: id, name }),
  z.object({ type: z.literal("person.remove"), personId: id }),
  z.object({
    type: z.literal("item.claim"),
    itemId: id,
    personId: id,
    portions: z.number().int().min(0).max(1000),
  }),
  z.object({
    type: z.literal("split.set"),
    targetId: id,
    splitting: z.union([ItemSplittingInput, AdjustmentSplittingInput]),
  }),
  z.object({
    type: z.literal("items.replace"),
    lineItems: z
      .array(
        z.object({
          id,
          name,
          quantity: z.number().positive().max(10_000),
          totalPriceInCents: cents,
        })
      )
      .max(500),
    adjustments: z.array(z.object({ id, name, amountInCents: cents })).max(100),
  }),
  z.object({
    type: z.literal("bill.update"),
    billName: z.string().max(80).optional(),
    businessName: z.string().max(80).optional(),
    dateAsISOString: z.string().max(40).optional(),
  }),
  z.object({ type: z.literal("bill.setPayer"), personId: id.nullable() }),
  z.object({ type: z.literal("payment.mark"), personId: id, paid: z.boolean() }),
  z.object({ type: z.literal("bill.lock"), locked: z.boolean() }),
  z.object({
    type: z.literal("bill.currency"),
    currency: currencyCode.nullable(),
    conversion: z.object({ currency: currencyCode, totalInCents: z.number().int().positive().max(1e13) }).nullable(),
  }),
])

export type Op = z.infer<typeof OpSchema>
export type ItemSplittingInput = z.infer<typeof ItemSplittingInput>
export type AdjustmentSplittingInput = z.infer<typeof AdjustmentSplittingInput>

export type Role = "owner" | "guest"
export type OpContext = { role: Role; now: string }

export type OpErrorCode =
  | "locked"
  | "forbidden"
  | "not-found"
  | "duplicate-name"
  | "invalid"
  | "exceeds-total"

export class OpError extends Error {
  constructor(
    readonly code: OpErrorCode,
    message: string
  ) {
    super(message)
    this.name = "OpError"
  }
}

export type OpResult = { ok: true; receipt: Receipt } | { ok: false; error: OpError }

const OWNER_ONLY = new Set<Op["type"]>([
  "person.remove",
  "items.replace",
  "bill.update",
  "bill.setPayer",
  "bill.lock",
  "bill.currency",
])

/** Once a bill is finalised only settling-up operations are allowed. */
// Currency only changes how amounts are shown, so it can be set after finalising (card statements arrive late).
const ALLOWED_WHEN_LOCKED = new Set<Op["type"]>(["payment.mark", "bill.setPayer", "bill.lock", "bill.currency"])

function fail(code: OpErrorCode, message: string): never {
  throw new OpError(code, message)
}

function requirePerson(receipt: Receipt, personId: string) {
  const person = receipt.people.find((p) => p.id === personId)
  if (!person) fail("not-found", "That person is no longer on this bill.")
  return person
}

function cleanName(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, " ")
  if (!trimmed) fail("invalid", "Please enter a name.")
  return trimmed
}

function assertExactFits(total: number, amounts: { amountInCents: number }[], label: string) {
  const sum = amounts.reduce((s, a) => s + a.amountInCents, 0)
  const signsMatch = amounts.every((a) => a.amountInCents === 0 || Math.sign(a.amountInCents) === Math.sign(total))
  if (!signsMatch || Math.abs(sum) > Math.abs(total)) {
    fail("exceeds-total", `Those amounts add up to more than ${label} costs.`)
  }
}

function setLineItem(receipt: Receipt, item: ReceiptLineItem): Receipt {
  return { ...receipt, lineItems: receipt.lineItems.map((i) => (i.id === item.id ? item : i)) }
}

function setAdjustment(receipt: Receipt, adjustment: ReceiptAdjustment): Receipt {
  return {
    ...receipt,
    adjustments: receipt.adjustments.map((a) => (a.id === adjustment.id ? adjustment : a)),
  }
}

function applyUnchecked(receipt: Receipt, op: Op, ctx: OpContext): Receipt {
  switch (op.type) {
    case "person.add": {
      const personName = cleanName(op.person.name)
      if (receipt.people.some((p) => p.id === op.person.id)) return receipt // idempotent retry
      const clash = findPersonByName(receipt.people, personName)
      if (clash) fail("duplicate-name", `${clash.name} is already on this bill.`)
      return { ...receipt, people: [...receipt.people, { id: op.person.id, name: personName }] }
    }

    case "person.rename": {
      requirePerson(receipt, op.personId)
      const personName = cleanName(op.name)
      const clash = findPersonByName(receipt.people, personName)
      if (clash && clash.id !== op.personId) fail("duplicate-name", `${clash.name} is already on this bill.`)
      return {
        ...receipt,
        people: receipt.people.map((p) => (p.id === op.personId ? { ...p, name: personName } : p)),
      }
    }

    case "person.remove": {
      if (!receipt.people.some((p) => p.id === op.personId)) return receipt // already gone
      // normalizeReceipt drops their claims and unsets them as payer.
      return { ...receipt, people: receipt.people.filter((p) => p.id !== op.personId) }
    }

    case "item.claim": {
      requirePerson(receipt, op.personId)
      const item = receipt.lineItems.find((i) => i.id === op.itemId)
      if (!item) fail("not-found", "That item is no longer on this bill.")
      const method = item.splitting?.method ?? "units"
      if (method === "exact") {
        fail("invalid", `${item.name || "This item"} is split by exact amounts — edit the split instead.`)
      }
      const others = (item.splitting?.portions ?? []).filter((p) => p.personId !== op.personId)
      const portions = op.portions > 0 ? [...others, { personId: op.personId, portions: op.portions }] : others
      return setLineItem(receipt, { ...item, splitting: { method, portions } })
    }

    case "split.set": {
      const item = receipt.lineItems.find((i) => i.id === op.targetId)
      const peopleIds = new Set(receipt.people.map((p) => p.id))
      const s = op.splitting
      const mentioned = "portions" in s ? s.portions : "amounts" in s ? s.amounts : []
      for (const m of mentioned) {
        if (!peopleIds.has(m.personId)) fail("not-found", "Someone in this split is no longer on the bill.")
      }

      if (item) {
        if (s.method !== "units" && s.method !== "shares" && s.method !== "exact") {
          fail("invalid", "Items can be split by quantity, shares or exact amounts.")
        }
        if (s.method === "exact") assertExactFits(item.totalPriceInCents, s.amounts, item.name || "this item")
        const next = normalizeLineItem({ ...item, splitting: s }, peopleIds)!
        return setLineItem(receipt, next)
      }

      const adjustment = receipt.adjustments.find((a) => a.id === op.targetId)
      if (!adjustment) fail("not-found", "That line is no longer on this bill.")
      if (s.method === "units") fail("invalid", "Charges can't be split by quantity.")
      if (s.method === "exact") {
        assertExactFits(adjustment.amountInCents, s.amounts, adjustment.name || "this charge")
      }
      return setAdjustment(receipt, normalizeAdjustment({ ...adjustment, splitting: s }, peopleIds)!)
    }

    case "items.replace": {
      const ids = [...op.lineItems.map((i) => i.id), ...op.adjustments.map((a) => a.id)]
      if (new Set(ids).size !== ids.length) fail("invalid", "Two lines share the same id.")
      const previousItems = new Map(receipt.lineItems.map((i) => [i.id, i]))
      const previousAdjustments = new Map(receipt.adjustments.map((a) => [a.id, a]))
      return {
        ...receipt,
        lineItems: op.lineItems.map((i) => ({
          id: i.id,
          name: i.name.trim(),
          quantity: i.quantity,
          totalPriceInCents: i.totalPriceInCents,
          splitting: previousItems.get(i.id)?.splitting ?? { method: "units", portions: [] },
        })),
        adjustments: op.adjustments.map((a) => ({
          id: a.id,
          name: a.name.trim(),
          amountInCents: a.amountInCents,
          splitting: previousAdjustments.get(a.id)?.splitting ?? { method: "proportional" },
        })),
      }
    }

    case "bill.update": {
      const metadata = { ...receipt.metadata }
      if (op.businessName !== undefined) metadata.businessName = op.businessName.trim()
      if (op.dateAsISOString !== undefined) metadata.dateAsISOString = op.dateAsISOString
      return {
        ...receipt,
        metadata,
        ...(op.billName !== undefined ? { billName: op.billName.trim() } : {}),
      }
    }

    case "bill.currency": {
      if (op.conversion && !op.currency) fail("invalid", "Choose the receipt's currency first.")
      if (op.conversion && op.conversion.currency === op.currency) fail("invalid", "That's the same currency as the receipt.")
      const metadata = { ...receipt.metadata }
      if (op.currency) metadata.currency = op.currency
      else delete metadata.currency
      if (op.conversion) metadata.conversion = { currency: op.conversion.currency, totalInCents: op.conversion.totalInCents }
      else delete metadata.conversion
      return { ...receipt, metadata }
    }

    case "bill.setPayer": {
      const metadata = { ...receipt.metadata }
      if (op.personId === null) {
        delete metadata.paidBy
        return { ...receipt, metadata }
      }
      requirePerson(receipt, op.personId)
      metadata.paidBy = op.personId
      // The payer can't owe themselves; drop any payment recorded against them.
      return {
        ...receipt,
        metadata,
        people: receipt.people.map((p) => {
          if (p.id !== op.personId || !p.payment) return p
          const { payment: _payment, ...rest } = p
          return rest
        }),
      }
    }

    case "payment.mark": {
      requirePerson(receipt, op.personId)
      if (op.paid && receipt.metadata.paidBy === op.personId) {
        fail("invalid", "The person who paid the bill doesn't owe anything.")
      }
      const share = op.paid ? personTotal(computeSplit(receipt), op.personId) : 0
      return {
        ...receipt,
        people: receipt.people.map((p) => {
          if (p.id !== op.personId) return p
          if (!op.paid) {
            const { payment: _payment, ...rest } = p
            return rest
          }
          return { ...p, payment: { amountInCents: share, at: ctx.now } }
        }),
      }
    }

    case "bill.lock":
      return { ...receipt, isSettled: op.locked }
  }
}

export function applyOp(receipt: Receipt, op: Op, ctx: OpContext): OpResult {
  try {
    if (OWNER_ONLY.has(op.type) && ctx.role !== "owner") {
      fail("forbidden", "Only the person who created this bill can do that.")
    }
    if (receipt.isSettled && !ALLOWED_WHEN_LOCKED.has(op.type)) {
      fail("locked", "This bill has been finalised — splits can't be changed.")
    }
    return { ok: true, receipt: normalizeReceipt(applyUnchecked(receipt, op, ctx)) }
  } catch (error) {
    if (error instanceof OpError) return { ok: false, error }
    throw error
  }
}

/** Apply operations in order; all or nothing. */
export function applyOps(receipt: Receipt, ops: Op[], ctx: OpContext): OpResult {
  let current = receipt
  for (const op of ops) {
    const result = applyOp(current, op, ctx)
    if (!result.ok) return result
    current = result.receipt
  }
  return { ok: true, receipt: current }
}
