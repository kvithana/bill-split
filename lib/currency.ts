import type { Receipt } from "@/lib/types"
import type { SplitResult } from "@/lib/split/engine"
import { allocate } from "@/lib/split/allocate"
import { formatCurrency } from "@/lib/money"

/** Currencies people commonly pay in, roughly by how often travellers meet them. */
export const COMMON_CURRENCIES = [
  "AUD", "USD", "EUR", "GBP", "NZD", "CAD", "JPY", "KRW", "CNY", "HKD", "TWD", "SGD",
  "THB", "VND", "IDR", "MYR", "PHP", "INR", "LKR", "AED", "CHF", "SEK", "NOK", "DKK",
  "ISK", "PLN", "CZK", "HUF", "TRY", "MXN", "BRL", "ARS", "CLP", "COP", "PEN", "ZAR",
  "EGP", "MAD", "ILS", "SAR", "QAR", "FJD", "XPF",
] as const

export function isCurrencyCode(code: string | undefined | null): code is string {
  if (!code || !/^[A-Z]{3}$/.test(code)) return false
  try {
    new Intl.NumberFormat("en", { style: "currency", currency: code })
    return true
  } catch {
    return false
  }
}

/** Every currency this browser knows about, common ones first. */
export function allCurrencies(): string[] {
  const supported: string[] =
    typeof Intl !== "undefined" && "supportedValuesOf" in Intl
      ? (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf("currency")
      : []
  const common = new Set<string>(COMMON_CURRENCIES)
  return [...COMMON_CURRENCIES, ...supported.filter((c) => !common.has(c)).sort()]
}

let names: Intl.DisplayNames | null | undefined
export function currencyName(code: string): string {
  if (names === undefined) {
    try {
      names = new Intl.DisplayNames(["en"], { type: "currency" })
    } catch {
      names = null
    }
  }
  return names?.of(code) ?? code
}

/** 🇯🇵 for JPY, 🇪🇺 for EUR; a globe for currencies shared by many countries. */
export function currencyFlag(code: string): string {
  if (/^X/.test(code)) return "🌐"
  return String.fromCodePoint(...[...code.slice(0, 2)].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65))
}

/** "A$", "¥", "€"… the symbol shown before an amount. */
export function currencySymbol(code: string | undefined): string {
  if (!code) return "$"
  try {
    const part = new Intl.NumberFormat("en-US", { style: "currency", currency: code }).formatToParts(0).find((p) => p.type === "currency")
    return part?.value ?? code
  } catch {
    return code
  }
}

/** 0 for yen and won, 2 for most currencies. */
export function fractionDigits(code: string | undefined): number {
  if (!code) return 2
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: code }).resolvedOptions().maximumFractionDigits ?? 2
  } catch {
    return 2
  }
}

const formatters = new Map<string, Intl.NumberFormat>()

/**
 * Format an amount stored as hundredths of the currency's unit. Without a currency this is
 * the app's plain "$12.50". Currencies without minor units (JPY, KRW) show whole numbers.
 */
export function formatMoney(cents: number, currency?: string): string {
  if (!currency) return formatCurrency(cents)
  let f = formatters.get(currency)
  if (!f) {
    try {
      f = new Intl.NumberFormat("en-US", { style: "currency", currency })
    } catch {
      return formatCurrency(cents)
    }
    formatters.set(currency, f)
  }
  return f.format((Number.isFinite(cents) ? Math.round(cents) : 0) / 100)
}

const REGION_CURRENCY: Record<string, string> = {
  AU: "AUD", US: "USD", GB: "GBP", NZ: "NZD", CA: "CAD", JP: "JPY", KR: "KRW", CN: "CNY", HK: "HKD",
  TW: "TWD", SG: "SGD", TH: "THB", VN: "VND", ID: "IDR", MY: "MYR", PH: "PHP", IN: "INR", AE: "AED",
  CH: "CHF", SE: "SEK", NO: "NOK", DK: "DKK", PL: "PLN", CZ: "CZK", MX: "MXN", BR: "BRL", ZA: "ZAR",
  DE: "EUR", FR: "EUR", ES: "EUR", IT: "EUR", NL: "EUR", IE: "EUR", PT: "EUR", AT: "EUR", BE: "EUR",
  FI: "EUR", GR: "EUR",
}

/** A sensible "home currency" for this device: the one used last, else from the language region. */
export function guessHomeCurrency(): string {
  try {
    const saved = localStorage.getItem("split-home-currency")
    if (isCurrencyCode(saved)) return saved
  } catch {}
  const region = typeof navigator !== "undefined" ? navigator.language.split("-")[1]?.toUpperCase() : undefined
  return (region && REGION_CURRENCY[region]) || "AUD"
}

export function rememberHomeCurrency(code: string) {
  try {
    localStorage.setItem("split-home-currency", code)
  } catch {}
}

/**
 * How a bill's money is shown. Receipt amounts are always in the bill's currency. If the
 * payer recorded what it cost them at home, what each person owes is converted at that
 * rate, divided so the converted shares add up to exactly what the payer was charged.
 */
export interface Money {
  /** The receipt's currency, if set. */
  currency?: string
  /** Set when amounts owed are converted to the payer's home currency. */
  home?: { currency: string; totalInCents: number; rate: number }
  /** An amount from the receipt, in the receipt's currency. */
  bill: (cents: number) => string
  /** An amount owed (a total, a payment), in home currency when converted. */
  owed: (cents: number) => string
  /** One person's share, converted exactly when there's a home currency. */
  share: (personId: string, billCents: number) => string
  /** The original amount in the receipt's currency, only when it differs from `owed`. */
  original: (cents: number) => string | null
}

export function makeMoney(receipt: Pick<Receipt, "metadata">, split?: Pick<SplitResult, "totalInCents" | "people" | "unallocated">): Money {
  const currency = isCurrencyCode(receipt.metadata.currency) ? receipt.metadata.currency : undefined
  const bill = (cents: number) => formatMoney(cents, currency)
  const conversion = receipt.metadata.conversion
  if (!currency || !conversion || !isCurrencyCode(conversion.currency) || !split || split.totalInCents <= 0) {
    return { currency, bill, owed: bill, share: (_id, cents) => bill(cents), original: () => null }
  }

  const rate = conversion.totalInCents / split.totalInCents
  const shares = allocate(conversion.totalInCents, [
    ...split.people.map((p) => ({ key: p.personId, weight: p.totalInCents })),
    { key: "\u0000unclaimed", weight: split.unallocated.totalInCents },
  ])
  const toHome = (cents: number) => Math.round(cents * rate)
  const owed = (cents: number) => formatMoney(toHome(cents), conversion.currency)
  return {
    currency,
    home: { currency: conversion.currency, totalInCents: conversion.totalInCents, rate },
    bill,
    owed,
    share: (personId, billCents) => {
      const exact = shares.get(personId)
      return formatMoney(billCents > 0 && exact !== undefined ? exact : toHome(billCents), conversion.currency)
    },
    original: bill,
  }
}
