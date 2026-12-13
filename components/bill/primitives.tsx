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
        "inline-flex shrink-0 items-center justify-center rounded-full font-mono font-bold text-white ring-2 ring-white",
        size === "sm" && "h-5 w-5 text-[9px]",
        size === "md" && "h-7 w-7 text-[11px]",
        size === "lg" && "h-9 w-9 text-xs",
        className
      )}
      style={{ backgroundColor: colorFor(people, personId) }}
    >
      {initials(person?.name ?? "?")}
    </span>
  )
}

/** − n + control. Large touch targets; never goes below `min`. */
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
  return (
    <div className="flex items-center gap-1" role="group" aria-label={label}>
      <button
        type="button"
        className="flex h-9 w-9 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-700 transition hover:bg-gray-50 active:scale-95 disabled:opacity-30"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={disabled || value <= min}
        aria-label={`Less ${label}`}
      >
        <Minus className="h-4 w-4" />
      </button>
      <span className="w-7 text-center font-mono text-base font-bold tabular-nums" aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        className="flex h-9 w-9 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-700 transition hover:bg-gray-50 active:scale-95 disabled:opacity-30"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={disabled || value >= max}
        aria-label={`More ${label}`}
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  )
}

/**
 * A dollars field that keeps whatever the person is typing, and reports cents (or null
 * while the text isn't a valid amount). Re-syncs when the value changes from outside.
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
      <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 font-mono text-sm text-gray-400">$</span>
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
        className={cn(
          "h-9 w-full rounded-sm border bg-white pl-5 pr-2 text-right font-mono text-sm tabular-nums outline-none focus:ring-2 focus:ring-black/20",
          invalid ? "border-red-400" : "border-gray-300"
        )}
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
      <div role="radiogroup" aria-label={label} aria-describedby={`${id}-hint`} className="flex rounded-md bg-gray-100 p-1">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={option.value === value}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              "flex-1 rounded px-2 py-1.5 text-xs font-medium transition",
              option.value === value ? "bg-white text-black shadow-sm" : "text-gray-500 hover:text-gray-800"
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
      {active?.hint && (
        <p id={`${id}-hint`} className="mt-2 text-xs text-gray-500">
          {active.hint}
        </p>
      )}
    </div>
  )
}

export function Pill({ tone = "gray", children }: { tone?: "gray" | "green" | "amber" | "blue" | "black"; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
        tone === "gray" && "bg-gray-100 text-gray-600",
        tone === "green" && "bg-green-100 text-green-800",
        tone === "amber" && "bg-amber-100 text-amber-800",
        tone === "blue" && "bg-blue-100 text-blue-800",
        tone === "black" && "bg-black text-white"
      )}
    >
      {children}
    </span>
  )
}

export function Sheet({ title, subtitle, children }: { title: ReactNode; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <div className="font-mono">
      <div className="border-b border-dashed border-gray-300 pb-3 pr-6">
        <div className="text-base font-bold uppercase">{title}</div>
        {subtitle && <div className="mt-0.5 text-xs text-gray-500">{subtitle}</div>}
      </div>
      {children}
    </div>
  )
}
