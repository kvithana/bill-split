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
    return (
      <Sheet title="Share this bill" subtitle="Let everyone claim their own items">
        <ul className="mt-4 space-y-3 text-sm">
          <li className="flex gap-3">
            <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" />
            <span>You get a link to send to the group — no app or sign-up needed to open it.</span>
          </li>
          <li className="flex gap-3">
            <Users className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" />
            <span>People tap what they had; everyone sees changes live and their share updates as they go.</span>
          </li>
          <li className="flex gap-3">
            <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" />
            <span>Anyone with the link can view and claim. You can reset the link at any time to shut out old copies.</span>
          </li>
        </ul>
        <Button className="mt-5 w-full" onClick={create} disabled={busy !== null || role !== "owner"}>
          {busy === "create" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
          {busy === "create" ? "Creating link…" : "Create share link"}
        </Button>
      </Sheet>
    )
  }

  const others = receipt.people.filter((p) => p.id !== meId)

  return (
    <Sheet title="Share this bill" subtitle="Anyone with this link can claim items">
      <div className="mt-4 flex items-center gap-2 rounded-md border border-dashed border-gray-300 bg-gray-50 p-2">
        <input
          readOnly
          aria-label="Share link"
          value={link}
          onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 bg-transparent font-mono text-xs text-gray-700 outline-none"
        />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        {canNativeShare && (
          <Button onClick={() => nativeShare(link)}>
            <Share2 className="h-4 w-4" /> Share…
          </Button>
        )}
        <Button variant={canNativeShare ? "outline" : "default"} className={cn(!canNativeShare && "col-span-2")} onClick={() => copy("main", `${message} ${link}`)}>
          {copied === "main" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied === "main" ? "Copied" : "Copy link"}
        </Button>
      </div>

      {others.length > 0 && (
        <div className="mt-5">
          <div className="text-[11px] uppercase tracking-wide text-gray-500">Personal links</div>
          <p className="mt-0.5 text-xs text-gray-500">Opens straight to their name — no “who are you?” step.</p>
          <ul className="mt-2 divide-y divide-dashed divide-gray-200">
            {others.map((person) => {
              const personal = shareUrl(receipt.shareKey!, { as: person.id })
              return (
                <li key={person.id} className="flex items-center gap-2 py-1.5">
                  <PersonAvatar people={receipt.people} personId={person.id} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-sm">{person.name}</span>
                  <Button size="sm" variant="ghost" onClick={() => copy(person.id, `${person.name}, ${message.charAt(0).toLowerCase()}${message.slice(1)} ${personal}`)} aria-label={`Copy ${person.name}'s link`}>
                    {copied === person.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied === person.id ? "Copied" : "Copy"}
                  </Button>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      {role === "owner" && (
        <div className="mt-5 border-t border-dashed border-gray-300 pt-3">
          {confirmReset ? (
            <div className="rounded-md bg-amber-50 p-3 text-xs text-amber-900">
              <p>The current link will stop working for everyone. You&apos;ll need to send the new one around.</p>
              <div className="mt-2 flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => setConfirmReset(false)}>
                  Keep link
                </Button>
                <Button size="sm" variant="destructive" onClick={reset} disabled={busy !== null}>
                  {busy === "reset" && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Reset link
                </Button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmReset(true)} className="text-xs text-gray-500 underline decoration-dotted underline-offset-2 hover:text-gray-800">
              Reset link (stops the old one working)
            </button>
          )}
        </div>
      )}
    </Sheet>
  )
}
