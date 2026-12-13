"use client"

import { useEffect, useState } from "react"
import { Check, Copy, Link2, Loader2, RefreshCw, Share2, Users } from "lucide-react"
import type { Receipt } from "@/lib/types"
import type { Role } from "@/lib/split/ops"
import { shareUrl } from "@/lib/client/api"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { PersonAvatar, Sheet } from "./primitives"

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

export function ShareSheet({
  receipt,
  role,
  isShared,
  meId,
  onShare,
  onReset,
  onError,
}: {
  receipt: Receipt
  role: Role
  isShared: boolean
  meId: string | null
  onShare: () => Promise<string>
  onReset: () => Promise<string>
  onError: (message: string) => void
}) {
  const [busy, setBusy] = useState<"create" | "reset" | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [canNativeShare, setCanNativeShare] = useState(false)
  useEffect(() => setCanNativeShare(typeof navigator !== "undefined" && typeof navigator.share === "function"), [])

  const link = receipt.shareKey ? shareUrl(receipt.shareKey) : null
  const venue = receipt.metadata.businessName || receipt.billName || "our bill"
  const message = `Tap what you had at ${venue} and see what you owe:`

  const flashCopied = (key: string) => {
    setCopied(key)
    setTimeout(() => setCopied((c) => (c === key ? null : c)), 2000)
  }

  const copy = async (key: string, text: string) => {
    if (await copyText(text)) flashCopied(key)
    else onError("Couldn't copy — press and hold the link to copy it.")
  }

  const create = async () => {
    setBusy("create")
    try {
      await onShare()
    } catch (e) {
      onError(e instanceof Error ? e.message : "Couldn't create a link.")
    } finally {
      setBusy(null)
    }
  }

  const nativeShare = async (url: string) => {
    try {
      await navigator.share({ title: venue, text: message, url })
    } catch (e) {
      // Dismissing the share sheet is not an error.
      if (e instanceof Error && e.name !== "AbortError") await copy("main", url)
    }
  }

  const reset = async () => {
    setBusy("reset")
    try {
      await onReset()
      setConfirmReset(false)
    } catch (e) {
      onError(e instanceof Error ? e.message : "Couldn't reset the link.")
    } finally {
      setBusy(null)
    }
  }

  if (!isShared || !link) {
    const points = [
      [Link2, "You get a link for the group chat. No app or sign-up needed to open it."],
      [Users, "Everyone taps what they had, and sees each other's changes live."],
      [RefreshCw, "Anyone with the link can claim. You can reset it to shut out old copies."],
    ] as const
    return (
      <Sheet title="Share this bill" subtitle="Let everyone claim their own items">
        <ul className="mt-5 space-y-4">
          {points.map(([Icon, text]) => (
            <li key={text} className="flex gap-3 text-base">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zone text-brand-text">
                <Icon className="h-[18px] w-[18px]" />
              </span>
              <span className="pt-1.5">{text}</span>
            </li>
          ))}
        </ul>
        <Button size="lg" className="mt-6 w-full" onClick={create} disabled={busy !== null || role !== "owner"}>
          {busy === "create" ? <Loader2 className="animate-spin" /> : <Link2 />}
          {busy === "create" ? "Creating link…" : "Create share link"}
        </Button>
      </Sheet>
    )
  }

  const others = receipt.people.filter((p) => p.id !== meId)

  return (
    <Sheet title="Invite people" subtitle="Anyone with this link can claim items">
      <input
        readOnly
        aria-label="Share link"
        value={link}
        onFocus={(e) => e.currentTarget.select()}
        className="mt-5 h-12 w-full truncate rounded-xl bg-zone px-4 text-base text-ink outline-none focus:ring-2 focus:ring-brand/30"
      />

      <div className={cn("mt-3 grid gap-2", canNativeShare ? "grid-cols-2" : "grid-cols-1")}>
        {canNativeShare && (
          <Button size="lg" onClick={() => nativeShare(link)}>
            <Share2 /> Share…
          </Button>
        )}
        <Button size="lg" variant={canNativeShare ? "secondary" : "default"} onClick={() => copy("main", `${message} ${link}`)}>
          {copied === "main" ? <Check /> : <Copy />}
          {copied === "main" ? "Copied" : "Copy link"}
        </Button>
      </div>

      {others.length > 0 && (
        <div className="mt-6">
          <h3 className="font-display text-lg font-semibold">Personal links</h3>
          <p className="mt-0.5 text-[15px] text-subtle">Opens straight to their name, so they skip the “who are you?” step.</p>
          <ul className="mt-2 divide-y divide-line">
            {others.map((person) => {
              const personal = shareUrl(receipt.shareKey!, { as: person.id })
              return (
                <li key={person.id} className="flex min-h-[56px] items-center gap-3 py-1.5">
                  <PersonAvatar people={receipt.people} personId={person.id} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-base">{person.name}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-brand-text"
                    onClick={() => copy(person.id, `${person.name}, ${message.charAt(0).toLowerCase()}${message.slice(1)} ${personal}`)}
                    aria-label={`Copy ${person.name}'s link`}
                  >
                    {copied === person.id ? <Check /> : <Copy />}
                    {copied === person.id ? "Copied" : "Copy"}
                  </Button>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {role === "owner" && (
        <div className="mt-6 border-t border-line pt-4">
          {confirmReset ? (
            <div className="rounded-xl bg-danger/10 p-4 text-[15px]">
              <p>The current link will stop working for everyone. You&apos;ll need to send the new one around.</p>
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => setConfirmReset(false)}>
                  Keep link
                </Button>
                <Button size="sm" variant="destructive" onClick={reset} disabled={busy !== null}>
                  {busy === "reset" && <Loader2 className="animate-spin" />} Reset link
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="ghost" size="sm" className="-ml-3 text-subtle" onClick={() => setConfirmReset(true)}>
              <RefreshCw /> Reset link
            </Button>
          )}
        </div>
      )}
    </Sheet>
  )
}
