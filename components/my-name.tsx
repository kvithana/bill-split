"use client"

import { useEffect, useState } from "react"
import { getMyName, setMyName } from "@/lib/client/identity"
import { signatureClass } from "@/components/bill/primitives"

/** Your name, kept on this device. New bills start with you on them, as the one who paid. */
export function MyName() {
  const [name, setName] = useState("")
  const [saved, setSaved] = useState("")
  useEffect(() => {
    const stored = getMyName()
    setName(stored)
    setSaved(stored)
  }, [])

  const save = () => {
    setMyName(name)
    setName(name.trim())
    setSaved(name.trim())
  }

  return (
    <form
      className="text-left"
      onSubmit={(e) => {
        e.preventDefault()
        save()
        ;(document.activeElement as HTMLElement | null)?.blur()
      }}
    >
      <label htmlFor="my-name" className="caps text-[13px] text-subtle">
        Your name
      </label>
      <input
        id="my-name"
        value={name}
        maxLength={60}
        autoComplete="given-name"
        enterKeyHint="done"
        placeholder="Sign here"
        onChange={(e) => setName(e.target.value)}
        onBlur={save}
        className={signatureClass}
      />
      <p className="mt-1.5 text-[13px] text-subtle" aria-live="polite">
        {saved ? "New bills start with you on them, as the one who paid." : "Add it and new bills start with you on them."}
      </p>
    </form>
  )
}
