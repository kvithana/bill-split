"use client"

import { useEffect, useId, useMemo, useState, type CSSProperties, type ReactNode } from "react"
import { Minus, Plus } from "lucide-react"
import type { Person } from "@/lib/types"
import { getColorForPerson, textOn } from "@/lib/colors"
import { centsToInput, parseMoney } from "@/lib/money"
import { currencySymbol, fractionDigits } from "@/lib/currency"
import { useMoney } from "./money"
import { cn } from "@/lib/utils"

/** Each person's pen colour. */
export function colorFor(people: Person[], personId: string): string {
  const index = people.findIndex((p) => p.id === personId)
  return index === -1 ? "#9a958b" : getColorForPerson(index)
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "")).toUpperCase()
}

/** A person's initials on their colour. */
export function PersonAvatar({
  people,
  personId,
  size = "md",
  className,
}: {
  people: Person[]
  personId: string
  size?: "sm" | "md" | "lg"
  className?: string
}) {
  const person = people.find((p) => p.id === personId)
  const color = colorFor(people, personId)
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center rounded-full font-bold",
        size === "sm" && "h-7 w-7 text-xs",
        size === "md" && "h-9 w-9 text-sm",
        size === "lg" && "h-11 w-11 text-base",
        className
      )}
      style={{ backgroundColor: color, color: textOn(color) }}
    >
      {initials(person?.name ?? "?")}
    </span>
  )
}

/** A person's name as a little coloured label: the same colour everywhere they appear. */
export function PersonTag({
  people,
  personId,
  children,
  className,
}: {
  people: Person[]
  personId: string
  children?: ReactNode
  className?: string
}) {
  const color = colorFor(people, personId)
  const name = people.find((p) => p.id === personId)?.name ?? "Someone"
  return (
    <span
      className={cn("inline-flex h-6 max-w-full items-center whitespace-nowrap rounded-sm px-1.5 text-[13px] font-semibold leading-none", className)}
      style={{ backgroundColor: color, color: textOn(color) }}
    >
      <span className="truncate">{name}</span>
      {children}
    </span>
  )
}

/** Text written on the receipt by hand, in a person's pen (or yours, in blue). */
export function Hand({ color, className, children }: { color?: string; className?: string; children: ReactNode }) {
  return (
    <span className={cn("font-hand text-[21px] font-semibold leading-none", !color && "text-brand-text", className)} style={color ? { color } : undefined}>
      {children}
    </span>
  )
}

/** − n + control with 44px targets; never goes below `min`. */
export function Stepper({
  value,
  onChange,
  min = 0,
  max = 99,
  label,
  disabled,
}: {
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  label: string
  disabled?: boolean
}) {
  const button =
    "flex h-11 w-11 items-center justify-center border-2 border-ink/80 text-ink transition-colors hover:bg-ink/5 active:bg-ink active:text-page disabled:border-ink/20 disabled:text-ink/30"
  return (
    <div className="flex items-center" role="group" aria-label={label}>
      <button type="button" className={button} onClick={() => onChange(Math.max(min, value - 1))} disabled={disabled || value <= min} aria-label={`Less ${label}`}>
        <Minus className="h-4 w-4" strokeWidth={2.5} />
      </button>
      <span className="w-9 text-center text-lg font-bold tabular-nums" aria-live="polite">
        {value}
      </span>
      <button type="button" className={button} onClick={() => onChange(Math.min(max, value + 1))} disabled={disabled || value >= max} aria-label={`More ${label}`}>
        <Plus className="h-4 w-4" strokeWidth={2.5} />
      </button>
    </div>
  )
}

/** Shared look for typed fields: 16px text so iOS doesn't zoom, 44px tall, square. */
export const fieldClass =
  "h-11 w-full border-2 border-ink/25 bg-page px-3 font-mono text-base text-ink placeholder:text-subtle/70 outline-none transition-colors focus:border-ink disabled:opacity-50"

/** A name you write yourself: a signature line in pen. */
export const signatureClass =
  "h-12 w-full border-0 border-b-2 border-ink/70 bg-transparent px-1 font-hand text-[28px] font-semibold leading-none text-brand-text placeholder:font-mono placeholder:text-base placeholder:font-normal placeholder:text-subtle/60 outline-none transition-colors focus:border-brand-text"

/**
 * A dollars field that keeps whatever the person is typing, and reports cents (or null
 * while the text isn't an amount). Re-syncs when the value changes from outside.
 */
export function MoneyInput({
  cents,
  onChange,
  label,
  className,
  allowNegative = true,
  placeholder,
  symbol,
}: {
  cents: number | null
  onChange: (cents: number | null) => void
  label: string
  className?: string
  allowNegative?: boolean
  placeholder?: string
  /** Currency symbol shown in the field; the bill's own by default. */
  symbol?: string
}) {
  const money = useMoney()
  const sign = symbol ?? currencySymbol(money.currency)
  // Yen, won…: whole amounts only, so no ".00" in the field
  const whole = !symbol && fractionDigits(money.currency) === 0
  const toText = (c: number) => (whole ? String(Math.round(c / 100)) : centsToInput(c))
  const [text, setText] = useState(cents === null ? "" : toText(cents))
  useEffect(() => {
    if (parseMoney(text) !== cents) setText(cents === null ? "" : toText(cents))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to outside changes
  }, [cents])

  const parsed = parseMoney(text)
  const invalid = text.trim() !== "" && (parsed === null || (!allowNegative && parsed < 0))

  return (
    <div className={cn("relative", className)}>
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-base text-subtle">{sign}</span>
      <input
        aria-label={label}
        aria-invalid={invalid || undefined}
        inputMode="decimal"
        autoComplete="off"
        placeholder={placeholder ?? (whole ? "0" : "0.00")}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          const next = parseMoney(e.target.value)
          onChange(next === null || (!allowNegative && next < 0) ? null : next)
        }}
        onBlur={() => {
          if (parsed !== null && !invalid) setText(toText(parsed))
        }}
        style={{ paddingLeft: `calc(1.1rem + ${sign.length}ch)` }}
        className={cn(fieldClass, "text-right tabular-nums", invalid && "border-danger focus:border-danger")}
      />
    </div>
  )
}

/** A row of printed boxes; the chosen one is reversed out in black. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  disabled,
}: {
  value: T
  options: { value: T; label: string; hint?: string }[]
  onChange: (value: T) => void
  label: string
  disabled?: boolean
}) {
  const id = useId()
  const active = options.find((o) => o.value === value)
  return (
    <div>
      <div role="radiogroup" aria-label={label} aria-describedby={`${id}-hint`} className="flex divide-x-2 divide-ink border-2 border-ink">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={option.value === value}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              "h-11 min-w-0 flex-1 truncate px-1.5 text-[13px] font-semibold uppercase tracking-[0.05em] transition-colors",
              option.value === value ? "bg-ink text-page" : "text-ink hover:bg-ink/5"
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
      {active?.hint && (
        <p id={`${id}-hint`} className="mt-2 text-sm text-subtle">
          {active.hint}
        </p>
      )}
    </div>
  )
}

export type PillTone = "neutral" | "brand" | "solid" | "danger"

/** A small printed tag. */
export function Pill({ tone = "neutral", children }: { tone?: PillTone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1 whitespace-nowrap border px-1.5 text-xs font-medium uppercase tracking-[0.05em]",
        tone === "neutral" && "border-ink/25 text-subtle",
        tone === "brand" && "border-brand-text/50 text-brand-text",
        tone === "solid" && "border-ink bg-ink text-page",
        tone === "danger" && "border-danger/60 text-danger-text"
      )}
    >
      {children}
    </span>
  )
}

/** A rubber stamp: PAID, FINAL, ALL SQUARE. */
export function Stamp({ children, rotate = -8, className }: { children: ReactNode; rotate?: number; className?: string }) {
  return (
    <span className={cn("stamp animate-stamp-in text-[13px]", className)} style={{ "--stamp-rotate": `${rotate}deg` } as CSSProperties}>
      {children}
    </span>
  )
}

/** A hand-drawn tick, drawn in as it appears. */
export function PenTick({ className, color }: { className?: string; color?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("pointer-events-none", className)} style={color ? { color } : undefined}>
      <path
        d="M4.5 17.5c2.6 1.6 5 4.4 7.2 8.3C15.6 17 21 9.6 29 3.5"
        pathLength={1}
        strokeDasharray={1}
        className="animate-pen-stroke"
        fill="none"
        stroke="currentColor"
        strokeWidth={3.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** - - - - - - printed rule. */
export function Rule({ double, className }: { double?: boolean; className?: string }) {
  return <div aria-hidden className={cn(double ? "rule-double" : "rule", className)} />
}

/** LABEL ........ VALUE */
export function Line({ label, value, className }: { label: ReactNode; value: ReactNode; className?: string }) {
  return (
    <div className={cn("flex [align-items:last_baseline]", className)}>
      <span className="min-w-0">{label}</span>
      <span className="leader" aria-hidden />
      <span className="shrink-0 tabular-nums">{value}</span>
    </div>
  )
}

/** A decorative barcode generated from the bill's id, so each receipt has its own. */
export function Barcode({ value, className }: { value: string; className?: string }) {
  const bars = useMemo(() => {
    let h = 2166136261
    const out: number[] = []
    for (let i = 0; i < 46; i++) {
      h ^= value.charCodeAt(i % Math.max(1, value.length)) + i
      h = Math.imul(h, 16777619) >>> 0
      out.push(h % 4)
    }
    return out
  }, [value])
  return (
    <div aria-hidden className={cn("flex h-11 items-stretch justify-center gap-[2px]", className)}>
      <span className="w-[2px] bg-ink" />
      <span className="w-[1px] bg-ink" />
      {bars.map((w, i) => (
        <span key={i} className={cn("bg-ink", i % 2 === 1 && "opacity-0")} style={{ width: `${w === 0 ? 1 : w}px` }} />
      ))}
      <span className="w-[1px] bg-ink" />
      <span className="w-[2px] bg-ink" />
    </div>
  )
}

export function Sheet({ title, subtitle, children }: { title: ReactNode; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="pr-10">
        <div className="font-display text-xl font-bold leading-tight">{title}</div>
        {subtitle && <div className="mt-1 text-sm text-subtle">{subtitle}</div>}
      </div>
      {children}
    </div>
  )
}

/** Section heading, printed in tracked capitals. */
export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="caps text-[13px] font-bold">{children}</h2>
      {aside && <span className="text-[13px] text-subtle">{aside}</span>}
    </div>
  )
}
