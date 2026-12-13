"use client"

import { useEffect, useId, useState, type ReactNode } from "react"
import { Minus, Plus } from "lucide-react"
import type { Person } from "@/lib/types"
import { getColorForPerson } from "@/lib/colors"
import { centsToInput, parseMoney } from "@/lib/money"
import { cn } from "@/lib/utils"

export function colorFor(people: Person[], personId: string): string {
  const index = people.findIndex((p) => p.id === personId)
  return index === -1 ? "#9ca3af" : getColorForPerson(index)
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? "?") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "")).toUpperCase()
}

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
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-white",
        size === "sm" && "h-7 w-7 text-xs",
        size === "md" && "h-9 w-9 text-sm",
        size === "lg" && "h-11 w-11 text-base",
        className
      )}
      style={{ backgroundColor: colorFor(people, personId) }}
    >
      {initials(person?.name ?? "?")}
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
    "flex h-11 w-11 items-center justify-center rounded-full bg-zone text-ink transition-colors hover:bg-zone/70 active:scale-95 disabled:opacity-30"
  return (
    <div className="flex items-center gap-1" role="group" aria-label={label}>
      <button type="button" className={button} onClick={() => onChange(Math.max(min, value - 1))} disabled={disabled || value <= min} aria-label={`Less ${label}`}>
        <Minus className="h-[18px] w-[18px]" />
      </button>
      <span className="w-8 text-center font-display text-lg font-semibold tabular-nums" aria-live="polite">
        {value}
      </span>
      <button type="button" className={button} onClick={() => onChange(Math.min(max, value + 1))} disabled={disabled || value >= max} aria-label={`More ${label}`}>
        <Plus className="h-[18px] w-[18px]" />
      </button>
    </div>
  )
}

/** Shared look for text fields: 16px text so iOS doesn't zoom, 44px tall. */
export const fieldClass =
  "h-11 w-full rounded-lg border border-line bg-page px-3 text-base text-ink placeholder:text-subtle/70 outline-none transition-colors focus:border-brand focus:ring-2 focus:ring-brand/25 disabled:opacity-50"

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
  placeholder = "0.00",
}: {
  cents: number | null
  onChange: (cents: number | null) => void
  label: string
  className?: string
  allowNegative?: boolean
  placeholder?: string
}) {
  const [text, setText] = useState(cents === null ? "" : centsToInput(cents))
  useEffect(() => {
    if (parseMoney(text) !== cents) setText(cents === null ? "" : centsToInput(cents))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to outside changes
  }, [cents])

  const parsed = parseMoney(text)
  const invalid = text.trim() !== "" && (parsed === null || (!allowNegative && parsed < 0))

  return (
    <div className={cn("relative", className)}>
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-base text-subtle">$</span>
      <input
        aria-label={label}
        aria-invalid={invalid || undefined}
        inputMode="decimal"
        autoComplete="off"
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          const next = parseMoney(e.target.value)
          onChange(next === null || (!allowNegative && next < 0) ? null : next)
        }}
        onBlur={() => {
          if (parsed !== null && !invalid) setText(centsToInput(parsed))
        }}
        className={cn(fieldClass, "pl-7 text-right tabular-nums", invalid && "border-danger focus:border-danger focus:ring-danger/25")}
      />
    </div>
  )
}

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
      <div role="radiogroup" aria-label={label} aria-describedby={`${id}-hint`} className="flex gap-1 rounded-xl bg-zone p-1">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={option.value === value}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              "h-10 min-w-0 flex-1 truncate rounded-lg px-2 text-sm font-medium transition-colors",
              option.value === value ? "bg-page text-ink shadow-sm" : "text-subtle hover:text-ink"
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

export function Pill({ tone = "neutral", children }: { tone?: PillTone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full px-2 text-xs font-medium",
        tone === "neutral" && "bg-zone text-subtle",
        tone === "brand" && "bg-brand/10 text-brand-text",
        tone === "solid" && "bg-brand text-white",
        tone === "danger" && "bg-danger/10 text-danger-text"
      )}
    >
      {children}
    </span>
  )
}

export function Sheet({ title, subtitle, children }: { title: ReactNode; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="pr-10">
        <div className="font-display text-[22px] font-semibold leading-tight">{title}</div>
        {subtitle && <div className="mt-1 text-[15px] text-subtle">{subtitle}</div>}
      </div>
      {children}
    </div>
  )
}

/** Small section heading: sentence case, not tracked capitals. */
export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h2 className="font-display text-lg font-semibold">{children}</h2>
      {aside && <span className="text-sm text-subtle">{aside}</span>}
    </div>
  )
}
