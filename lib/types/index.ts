import { z } from "zod"

/**
 * Bill documents are stored as JSONB in Supabase and in localStorage, so every
 * field added here must be optional or defaulted: older documents (and older
 * clients) never wrote it. `normalizeReceipt` upgrades whatever it is given to
 * the current shape; everything downstream may assume normalized data.
 */

export const PaymentSchema = z.object({
  /** What the person had paid when they were marked paid. Their share can change later. */
  amountInCents: z.number().int(),
  at: z.string(),
})

export const PersonSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  payment: PaymentSchema.optional(),
})

export const PersonPortionSchema = z.object({
  personId: z.string().min(1),
  /** Whole units ("2 of the 3 beers") or a share weight ("2 parts to 1"). */
  portions: z.number().int().positive(),
})

export const ExactAmountSchema = z.object({
  personId: z.string().min(1),
  amountInCents: z.number().int(),
})

/**
 * How a line item's price is divided.
 *  - units:  each person claims whole units out of `quantity`; unclaimed units stay unallocated.
 *            (Absent `method` on stored items means units: that is how every legacy bill worked.)
 *  - shares: the whole price is divided between claimants by weight. All weights 1 = split evenly.
 *  - exact:  each person pays a fixed amount; whatever is left stays unallocated.
 */
export const LineItemSplitMethodSchema = z.enum(["units", "shares", "exact"])

/**
 * How an adjustment (tip, surcharge, discount) is divided.
 *  - proportional: in line with what each person's items cost.
 *  - equal:        evenly between everyone on the bill.
 *  - shares:       between chosen people by weight. ("manual" is the legacy name.)
 *  - exact:        fixed amounts per person.
 */
export const AdjustmentSplitMethodSchema = z.enum(["proportional", "equal", "shares", "exact"])

export const LineItemSplittingSchema = z.object({
  method: LineItemSplitMethodSchema.optional(),
  portions: z.array(PersonPortionSchema).default([]),
  amounts: z.array(ExactAmountSchema).optional(),
})

export const AdjustmentSplittingSchema = z.object({
  method: AdjustmentSplitMethodSchema,
  portions: z.array(PersonPortionSchema).optional(),
  amounts: z.array(ExactAmountSchema).optional(),
})

export const ReceiptLineItemSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  quantity: z.number(),
  totalPriceInCents: z.number().int(),
  splitting: LineItemSplittingSchema.optional(),
})

export const ReceiptAdjustmentSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  amountInCents: z.number().int(),
  splitting: AdjustmentSplittingSchema,
})

export const ReceiptMetadataSchema = z.object({
  businessName: z.string().optional(),
  /** The total printed on the receipt (from OCR). The bill total is always computed from items. */
  totalInCents: z.number(),
  dateAsISOString: z.string().optional(),
  /** Person who paid the bill at the venue; everyone else owes them. */
  paidBy: z.string().optional(),
  /** ISO 4217 code of the receipt's currency (e.g. "JPY"). Unset means plain "$". */
  currency: z.string().regex(/^[A-Z]{3}$/).optional(),
  /** What the bill actually cost in the payer's home currency (e.g. from a card statement). */
  conversion: z
    .object({
      currency: z.string().regex(/^[A-Z]{3}$/),
      totalInCents: z.number().int().positive(),
    })
    .optional(),
})

export const ReceiptSchema = z.object({
  id: z.string().min(1),
  createdAt: z.string(),
  billName: z.string().optional(),
  people: z.array(PersonSchema),
  imageUrl: z.string(),
  metadata: ReceiptMetadataSchema,
  lineItems: z.array(ReceiptLineItemSchema),
  adjustments: z.array(ReceiptAdjustmentSchema),
  ownerId: z.string().optional(),
  deviceId: z.string().optional(),
  /** True once the bill lives in the cloud and can be shared. */
  isShared: z.boolean().optional(),
  lastSyncedAt: z.string().optional(),
  shareKey: z.string().optional(),
  /** Content hash; the server uses it for compare-and-swap writes. */
  hash: z.string().default(""),
  /** Finalised: splits are locked. Payments can still be recorded. */
  isSettled: z.boolean().optional(),
})

/** OCR output. The model must not invent claims, so line items carry no splitting. */
export const ReceiptScanLineItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  quantity: z.number(),
  totalPriceInCents: z.number(),
})

export const ReceiptScanAdjustmentSchema = z.object({
  id: z.string(),
  name: z.string(),
  amountInCents: z.number(),
  splitting: z
    .object({
      method: z.enum(["proportional", "equal", "manual"]),
      portions: z
        .array(z.object({ personId: z.string(), portions: z.number() }))
        .optional(),
    })
    .optional(),
})

export const ReceiptScanSchema = z.object({
  metadata: z.object({
    businessName: z.string().optional(),
    totalInCents: z.number(),
    dateAsISOString: z.string().optional(),
    /** ISO 4217 code if the receipt makes the currency clear (symbol, country, language). */
    currency: z.string().optional(),
  }),
  lineItems: z.array(ReceiptScanLineItemSchema),
  adjustments: z.array(ReceiptScanAdjustmentSchema),
})

export type Payment = z.infer<typeof PaymentSchema>
export type Person = z.infer<typeof PersonSchema>
export type PersonPortion = z.infer<typeof PersonPortionSchema>
export type ExactAmount = z.infer<typeof ExactAmountSchema>
export type LineItemSplitMethod = z.infer<typeof LineItemSplitMethodSchema>
export type AdjustmentSplitMethod = z.infer<typeof AdjustmentSplitMethodSchema>
export type LineItemSplitting = z.infer<typeof LineItemSplittingSchema>
export type AdjustmentSplitting = z.infer<typeof AdjustmentSplittingSchema>
export type ReceiptLineItem = z.infer<typeof ReceiptLineItemSchema>
export type ReceiptAdjustment = z.infer<typeof ReceiptAdjustmentSchema>
export type ReceiptMetadata = z.infer<typeof ReceiptMetadataSchema>
export type Receipt = z.infer<typeof ReceiptSchema>
export type ReceiptScan = z.infer<typeof ReceiptScanSchema>
