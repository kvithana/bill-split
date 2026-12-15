"use client"

import { useMemo, useState } from "react"
import { Check, ChevronDown, Search } from "lucide-react"
import type { Receipt } from "@/lib/types"
import type { Op } from "@/lib/split/ops"
import type { DispatchResult } from "@/lib/client/bill-sync"
import { computeSplit } from "@/lib/split/engine"
import { allCurrencies, currencyFlag, currencyName, currencySymbol, formatMoney, guessHomeCurrency, rememberHomeCurrency } from "@/lib/currency"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { fieldClass, MoneyInput, SectionTitle, Sheet } from "./primitives"

/** A searchable list of currencies, common ones first. */
export function CurrencyPicker({
  open,
  onOpenChange,
  value,
  onPick,
  title,
  allowNone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  value?: string
  onPick: (code: string | null) => void
  title: string
  allowNone?: boolean
}) {
  const [query, setQuery] = useState("")
  const all = useMemo(() => allCurrencies().map((code) => ({ code, name: currencyName(code) })), [])
  const q = query.trim().toLowerCase()
  const shown = q ? all.filter((c) => c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)) : all

  const pick = (code: string | null) => {
    onPick(code)
    onOpenChange(false)
    setQuery("")
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent focusFirstField>
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <Sheet title={title}>
          <div className="relative mt-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
            <input
              aria-label="Search currencies"
              placeholder="Yen, EUR, baht…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className={cn(fieldClass, "pl-9")}
            />
          </div>
          <ul className="-mx-1 mt-3 h-[50dvh] overflow-y-auto overscroll-contain" role="listbox" aria-label={title}>
            {allowNone && !q && (
              <li>
                <button type="button" role="option" aria-selected={!value} onClick={() => pick(null)} className="flex min-h-12 w-full items-center gap-3 px-1 text-left hover:bg-ink/[0.04]">
                  <span className="w-7 text-center text-xl" aria-hidden>
                    $
                  </span>
                  <span className="flex-1 text-[15px]">Not set</span>
                  {!value && <Check className="h-5 w-5" />}
                </button>
              </li>
            )}
            {shown.map((c) => (
              <li key={c.code}>
                <button type="button" role="option" aria-selected={c.code === value} onClick={() => pick(c.code)} className="flex min-h-12 w-full items-center gap-3 px-1 text-left hover:bg-ink/[0.04]">
                  <span className="w-7 text-center text-xl" aria-hidden>
                    {currencyFlag(c.code)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold">{c.code}</span>
                    <span className="block truncate text-[13px] text-subtle">{c.name}</span>
                  </span>
                  <span className="text-[15px] text-subtle">{currencySymbol(c.code)}</span>
                  {c.code === value && <Check className="h-5 w-5" />}
                </button>
              </li>
            ))}
            {shown.length === 0 && <li className="px-1 py-6 text-center text-[15px] text-subtle">No currency matches “{query}”.</li>}
          </ul>
        </Sheet>
      </DialogContent>
    </Dialog>
  )
}

function CurrencyButton({ code, placeholder, onClick, label, compact }: { code?: string; placeholder: string; onClick: () => void; label: string; compact?: boolean }) {
  return (
    <button type="button" aria-label={label} onClick={onClick} className={cn(fieldClass, "flex items-center gap-2 text-left")}>
      {code ? (
        <>
          <span aria-hidden className="text-lg">
            {currencyFlag(code)}
          </span>
          <span className="font-semibold">{code}</span>
          <span className="min-w-0 flex-1 truncate text-subtle">{compact ? "" : currencyName(code)}</span>
        </>
      ) : (
        <span className="flex-1 text-subtle">{placeholder}</span>
      )}
      <ChevronDown className="h-4 w-4 shrink-0 text-subtle" />
    </button>
  )
}

/**
 * Paid overseas? Set the receipt's currency, then what it cost you at home (from your card
 * statement). Everyone's share is then shown in your currency, adding up to exactly that.
 */
export function CurrencySettings({
  receipt,
  dispatch,
  notify,
}: {
  receipt: Receipt
  dispatch: (...ops: Op[]) => DispatchResult
  notify?: (message: string) => void
}) {
  const currency = receipt.metadata.currency
  const conversion = receipt.metadata.conversion
  const [picking, setPicking] = useState<"bill" | "home" | null>(null)
  const [home, setHome] = useState(conversion?.currency ?? (typeof window === "undefined" ? "AUD" : guessHomeCurrency()))
  const [cents, setCents] = useState<number | null>(conversion?.totalInCents ?? null)
  const [error, setError] = useState<string | null>(null)
  const total = useMemo(() => computeSplit(receipt).totalInCents, [receipt])

  const run = (op: Op) => {
    const result = dispatch(op)
    setError(result.ok ? null : result.error)
    return result.ok
  }

  const setBillCurrency = (code: string | null) => {
    const keep = code && conversion && conversion.currency !== code ? conversion : null
    if (run({ type: "bill.currency", currency: code, conversion: keep }) && code !== (currency ?? null)) {
      notify?.(code ? `Receipt is in ${code}` : "Receipt currency cleared")
    }
    if (code === home) setHome(code === "AUD" ? "USD" : "AUD")
  }

  const saveConversion = () => {
    if (!currency || !cents || cents <= 0) return
    if (run({ type: "bill.currency", currency, conversion: { currency: home, totalInCents: cents } })) {
      rememberHomeCurrency(home)
      notify?.(`Shares now in ${home}`)
    }
  }

  const clearConversion = () => {
    if (run({ type: "bill.currency", currency: currency ?? null, conversion: null })) {
      setCents(null)
      notify?.(`Shares back in ${currency}`)
    }
  }

  const dirty = conversion?.currency !== home || conversion?.totalInCents !== cents
  const rate = currency && cents && total > 0 ? cents / total : null

  return (
    <section aria-label="Currency" className="space-y-4">
      <SectionTitle>Currency</SectionTitle>
      <div>
        <span className="block text-[15px] font-medium">On the receipt</span>
        <div className="mt-1.5">
          <CurrencyButton code={currency} placeholder="Not set: amounts show as $" label="Receipt currency" onClick={() => setPicking("bill")} />
        </div>
      </div>

      {currency && (
        <div className="border-l-2 border-ink/20 pl-4">
          <span className="block text-[15px] font-medium">What it cost you</span>
          <p className="mt-0.5 text-[13px] text-subtle">From your card statement. Everyone then owes you in your currency.</p>
          <div className="mt-2 grid grid-cols-[7.5rem_minmax(0,1fr)] gap-2">
            <CurrencyButton compact code={home} placeholder="Choose" label="Your currency" onClick={() => setPicking("home")} />
            <MoneyInput cents={cents} onChange={setCents} label={`Cost in ${home}`} allowNegative={false} symbol={currencySymbol(home)} />
          </div>
          {rate && (
            <p className="mt-2 text-[13px] text-subtle tabular-nums">
              {formatMoney(total, currency)} → {formatMoney(cents!, home)} · 1 {currency} = {rate.toPrecision(3)} {home}
            </p>
          )}
          <div className="mt-3 flex gap-2">
            <Button size="sm" onClick={saveConversion} disabled={!cents || !dirty || home === currency}>
              {conversion ? "Update" : "Convert shares"}
            </Button>
            {conversion && (
              <Button size="sm" variant="ghost" onClick={clearConversion}>
                Remove
              </Button>
            )}
          </div>
          {home === currency && <p className="mt-2 text-[13px] text-subtle">That&apos;s the receipt&apos;s currency already.</p>}
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm font-medium text-danger-text">
          {error}
        </p>
      )}

      <CurrencyPicker open={picking === "bill"} onOpenChange={(o) => !o && setPicking(null)} value={currency} onPick={setBillCurrency} title="Receipt currency" allowNone />
      <CurrencyPicker
        open={picking === "home"}
        onOpenChange={(o) => !o && setPicking(null)}
        value={home}
        onPick={(code) => code && setHome(code)}
        title="Your currency"
      />
    </section>
  )
}
