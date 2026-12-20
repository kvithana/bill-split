"use client"

import type React from "react"
import { Button } from "@/components/ui/button"
import { Hand, Stamp } from "@/components/bill/primitives"
import { useReceiptStore } from "@/data/state"
import { useAnalyseReceipt } from "@/hooks/use-analyse-receipt"
import { getIp } from "@/hooks/use-ip"
import { ipHash } from "@/lib/ip-hash"
import { upload } from "@vercel/blob/client"
import { AnimatePresence, motion } from "framer-motion"
import { Camera, CheckCircle, CloudOff, ImageUp, Upload, X } from "lucide-react"
import { useState, useCallback, useEffect } from "react"
import { useOnline } from "@/hooks/use-online"
import { toast } from "@/hooks/use-toast"
import { useDropzone } from "react-dropzone"
import { Receipt } from "@/lib/types"
import { DEFAULT_ADJUSTMENT_METHOD } from "@/lib/split/normalize"
import { getDeviceId } from "@/lib/device-id"
import { generateId } from "@/lib/id"
import { getMyName, setIdentity } from "@/lib/client/identity"
import { includeMe } from "@/lib/split/include-me"

/** Puts your saved name on a new bill, marks it as you, and makes you the payer. */
function startWithMe(receipt: Receipt): Receipt {
  const { receipt: withMe, me } = includeMe(receipt, getMyName(), generateId)
  if (me) setIdentity(withMe.id, me)
  return withMe
}

type ImportState = "initial" | "uploading" | "analyzing" | "done" | "error"

export default function ReceiptImport({ onDone, initialFile }: { onDone: (id: string) => void; initialFile?: File | null }) {
  const online = useOnline()
  const [importState, setImportState] = useState<ImportState>("initial")
  const [previewImage, setPreviewImage] = useState<string | null>(null)
  const receipts = useReceiptStore((state) => state.receipts)
  const [analyse] = useAnalyseReceipt()
  const putReceipt = useReceiptStore((state) => state.putReceipt)
  const hasReceipts = !!Object.keys(receipts ?? {}).length

  const handleFile = useCallback(
    async (file: File) => {
      try {
        setImportState("uploading")

        // Create preview
        const reader = new FileReader()
        reader.onload = (e) => setPreviewImage(e.target?.result as string)
        reader.readAsDataURL(file)

        // Upload file
        const ip = await getIp()
        if (!ip) throw new Error("No IP address found")

        const path = [ipHash(ip), file.name].join("/")
        const newBlob = await upload(path, file, {
          access: "public",
          handleUploadUrl: "/api/receipt/upload",
        })

        // Analyze receipt
        setImportState("analyzing")
        const response = await analyse(newBlob.url)

        if (!response?.success || !response?.receipt) {
          throw new Error(response?.error ?? "Failed to analyze receipt")
        }

        // Success: start the bill with you on it, as the one who paid
        putReceipt(startWithMe(response.receipt))
        setImportState("done")
        setTimeout(() => onDone(response.receipt!.id), 1500)
      } catch (error) {
        setImportState("error")
        toast({
          title: "Error processing receipt",
          description: error instanceof Error ? error.message : "Unknown error occurred",
          variant: "destructive",
        })
      }
    },
    [analyse, putReceipt, onDone]
  )

  // A photo shared to the app from another one: scan it straight away
  const [sharedHandled, setSharedHandled] = useState(false)
  useEffect(() => {
    if (!initialFile || sharedHandled) return
    setSharedHandled(true)
    void handleFile(initialFile)
  }, [initialFile, sharedHandled, handleFile])

  const onDrop = useCallback(
    (acceptedFiles: File[]) => {
      const file = acceptedFiles[0]
      if (file) handleFile(file)
    },
    [handleFile]
  )

  const onDropRejected = useCallback(() => {
    toast({
      title: "Unsupported image format",
      description: "Please choose a JPEG, PNG, GIF, or WebP image.",
      variant: "destructive",
    })
  }, [])

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    onDrop,
    onDropRejected,
    accept: {
      "image/jpeg": [".jpeg", ".jpg"],
      "image/png": [".png"],
      "image/gif": [".gif"],
      "image/webp": [".webp"],
    },
    maxFiles: 1,
    multiple: false,
    noClick: true,
  })

  const DEMO_RECEIPT: Receipt = {
    id: generateId(),
    hash: "",
    imageUrl: "https://placehold.co/400x600",
    deviceId: getDeviceId(),
    ownerId: getDeviceId(),
    createdAt: new Date().toISOString(),
    billName: "Lunch at Burger Place",
    metadata: {
      businessName: "BURGER JOINT",
      totalInCents: 8745, // $87.45
      dateAsISOString: new Date().toISOString(),
    },
    people: [
      { id: generateId(), name: "Alice" },
      { id: generateId(), name: "Bob" },
      { id: generateId(), name: "Charlie" },
    ],
    lineItems: [
      {
        id: generateId(),
        name: "Classic Burger",
        quantity: 1,
        totalPriceInCents: 1595,
        splitting: { method: "units", portions: [] },
      },
      {
        id: generateId(),
        name: "Cheese Fries",
        quantity: 2,
        totalPriceInCents: 1190,
        splitting: { method: "units", portions: [] },
      },
      {
        id: generateId(),
        name: "Milkshake",
        quantity: 3,
        totalPriceInCents: 2385,
        splitting: { method: "units", portions: [] },
      },
      {
        id: generateId(),
        name: "Onion Rings",
        quantity: 4,
        totalPriceInCents: 895,
        splitting: { method: "units", portions: [] },
      },
    ],
    adjustments: [
      {
        id: generateId(),
        name: "Credit Card Surcharge (1.5%)",
        amountInCents: 680,
        splitting: { method: DEFAULT_ADJUSTMENT_METHOD, portions: [] },
      },
      {
        id: generateId(),
        name: "Tip (10%)",
        amountInCents: 2000,
        splitting: { method: DEFAULT_ADJUSTMENT_METHOD, portions: [] },
      },
    ],
  }
  const handleCameraClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      const input = document.createElement("input")
      input.type = "file"
      input.accept = "image/jpeg,image/png,image/gif,image/webp"
      input.capture = "environment"
      input.onchange = (e) => {
        const file = (e.target as HTMLInputElement).files?.[0]
        if (file) handleFile(file)
      }
      input.click()
    },
    [handleFile]
  )

  const handleBrowseClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation()
      open()
    },
    [open]
  )

  return (
    <div className="w-full">
      <AnimatePresence mode="wait">
        {importState === "initial" && (
          <motion.div key="initial" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div
              {...getRootProps()}
              className={`flex min-h-[300px] flex-col items-center justify-center border-2 border-dashed p-6 text-center transition-colors ${
                isDragActive ? "border-ink bg-ink/5" : "border-ink/35"
              }`}
            >
              <input {...getInputProps()} />
              <span className="flex h-14 w-14 items-center justify-center border-2 border-ink">
                <ImageUp className="h-7 w-7" />
              </span>
              <p className="mt-4 font-display text-lg font-bold">{isDragActive ? "Drop it here" : "Add the receipt"}</p>
              <p className="mt-1 max-w-[30ch] text-sm text-subtle">A clear, flat photo works best. You can fix anything we misread.</p>
              <div className="mt-6 flex w-full max-w-xs flex-col gap-2">
                <Button size="lg" type="button" onClick={handleCameraClick} disabled={!online}>
                  <Camera /> Take a photo
                </Button>
                <Button size="lg" variant="outline" type="button" onClick={handleBrowseClick} disabled={!online}>
                  <Upload /> Choose a photo
                </Button>
              </div>
              {!online && (
                <p className="mt-4 flex max-w-[30ch] items-start gap-2 text-left text-sm text-subtle">
                  <CloudOff className="mt-0.5 h-4 w-4 shrink-0" /> You&apos;re offline. Reading a receipt needs a connection; the demo bill works offline.
                </p>
              )}
            </div>
          </motion.div>
        )}

        {(importState === "uploading" || importState === "analyzing") && (
          <motion.div
            key="processing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="min-h-[300px]"
            aria-live="polite"
          >
            {/* Your photo under the scanner: one line sweeps down it while it's read. */}
            <div className="flex flex-col items-center pt-2 text-center">
              <div className="relative w-full max-w-[15rem] overflow-hidden border-2 border-ink/15 bg-ink/[0.03]">
                {previewImage ? (
                  <img src={previewImage} alt="" className="block max-h-[260px] w-full object-cover object-top opacity-70 grayscale" />
                ) : (
                  <div className="h-[260px]" />
                )}
                <div aria-hidden className="absolute inset-x-0 top-0 h-full animate-scan">
                  <div className="absolute inset-x-0 top-0 h-12 -translate-y-full bg-gradient-to-b from-transparent to-brand-text/15" />
                  <div className="absolute inset-x-0 top-0 h-0.5 -translate-y-1/2 bg-brand-text shadow-[0_0_12px_rgb(var(--brand-text))]" />
                </div>
              </div>
              <p className="mt-6 font-display text-lg font-bold">{importState === "uploading" ? "Uploading photo…" : "Reading the receipt…"}</p>
              <p className="mt-1 text-sm text-subtle">{importState === "uploading" ? "This takes a moment." : "Finding items, prices, tax and tip."}</p>
            </div>
          </motion.div>
        )}

        {importState === "done" && (
          <motion.div
            key="done"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex min-h-[300px] flex-col items-center justify-center text-center"
            aria-live="polite"
          >
            <Stamp rotate={-6} className="text-3xl text-ink">
              <CheckCircle className="h-7 w-7" /> Got it
            </Stamp>
            <p className="mt-6 text-sm text-subtle">Opening your bill…</p>
          </motion.div>
        )}

        {importState === "error" && (
          <motion.div
            key="error"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex min-h-[300px] flex-col items-center justify-center text-center"
            role="alert"
          >
            <Stamp rotate={-10} className="text-3xl">
              <X className="h-7 w-7" /> Void
            </Stamp>
            <p className="mt-6 font-display text-lg font-bold">We couldn&apos;t read that receipt</p>
            <p className="mt-1 text-sm text-subtle">Try a sharper photo with the whole receipt in frame.</p>
            <Button size="lg" variant="outline" className="mt-6" onClick={() => setImportState("initial")}>
              Try again
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      {importState === "initial" && !hasReceipts && (
        <div className="mt-6 text-center">
          <button
            type="button"
            className="inline-flex h-11 items-center"
            onClick={() => {
              putReceipt(startWithMe(DEMO_RECEIPT))
              setImportState("done")
              setTimeout(() => onDone(DEMO_RECEIPT.id), 1200)
            }}
          >
            <Hand className="text-[23px] underline decoration-2 underline-offset-4">No receipt handy? Try a demo bill →</Hand>
          </button>
        </div>
      )}
    </div>
  )
}
