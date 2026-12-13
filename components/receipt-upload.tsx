"use client"

import type React from "react"
import { Button } from "@/components/ui/button"
import { useReceiptStore } from "@/data/state"
import { useAnalyseReceipt } from "@/hooks/use-analyse-receipt"
import { getIp } from "@/hooks/use-ip"
import { ipHash } from "@/lib/ip-hash"
import { upload } from "@vercel/blob/client"
import { AnimatePresence, motion } from "framer-motion"
import { Camera, CheckCircle, ImageUp, Upload, X } from "lucide-react"
import { useState, useCallback } from "react"
import { toast } from "@/hooks/use-toast"
import { useDropzone } from "react-dropzone"
import { Receipt } from "@/lib/types"
import { DEFAULT_ADJUSTMENT_METHOD } from "@/lib/split/normalize"
import { getDeviceId } from "@/lib/device-id"
import { generateId } from "@/lib/id"

type ImportState = "initial" | "uploading" | "analyzing" | "done" | "error"

export default function ReceiptImport({ onDone }: { onDone: (id: string) => void }) {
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

        // Success
        putReceipt(response.receipt)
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
    <div className="mx-auto w-full max-w-2xl px-4 pb-10 pt-6">
      <AnimatePresence mode="wait">
        {importState === "initial" && (
          <motion.div key="initial" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div
              {...getRootProps()}
              className={`flex min-h-[340px] flex-col items-center justify-center rounded-2xl border-2 p-6 text-center transition-colors ${
                isDragActive ? "border-brand bg-brand/10" : "border-transparent bg-zone"
              }`}
            >
              <input {...getInputProps()} />
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-page text-brand-text">
                <ImageUp className="h-8 w-8" />
              </span>
              <p className="mt-4 font-display text-[22px] font-semibold">{isDragActive ? "Drop it here" : "Add the receipt"}</p>
              <p className="mt-1 max-w-xs text-base text-subtle">A clear, flat photo works best. You can fix anything we misread.</p>
              <div className="mt-6 flex w-full max-w-xs flex-col gap-2">
                <Button size="lg" type="button" onClick={handleCameraClick}>
                  <Camera /> Take a photo
                </Button>
                <Button size="lg" variant="outline" type="button" onClick={handleBrowseClick}>
                  <Upload /> Choose a photo
                </Button>
              </div>
            </div>
          </motion.div>
        )}

        {(importState === "uploading" || importState === "analyzing") && (
          <motion.div
            key="processing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="relative min-h-[340px] overflow-hidden rounded-2xl bg-zone"
            aria-live="polite"
          >
            {previewImage && <img src={previewImage} alt="" className="absolute inset-0 h-full w-full object-contain opacity-30" />}
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <div className="h-12 w-12 animate-spin rounded-full border-4 border-line border-t-brand" />
              <p className="mt-5 font-display text-[22px] font-semibold">{importState === "uploading" ? "Uploading photo…" : "Reading the receipt…"}</p>
              <p className="mt-1 text-base text-subtle">{importState === "uploading" ? "This takes a moment." : "Finding items, prices, tax and tip."}</p>
            </div>
          </motion.div>
        )}

        {importState === "done" && (
          <motion.div
            key="done"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            className="flex min-h-[340px] flex-col items-center justify-center rounded-2xl bg-brand text-center text-white"
            aria-live="polite"
          >
            <CheckCircle className="h-14 w-14" />
            <p className="mt-4 font-display text-[22px] font-semibold">Got it</p>
            <p className="mt-1 text-base text-white/85">Opening your bill…</p>
          </motion.div>
        )}

        {importState === "error" && (
          <motion.div
            key="error"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            className="flex min-h-[340px] flex-col items-center justify-center rounded-2xl bg-danger/10 p-6 text-center"
            role="alert"
          >
            <X className="h-12 w-12 text-danger-text" />
            <p className="mt-4 font-display text-[22px] font-semibold">We couldn&apos;t read that receipt</p>
            <p className="mt-1 text-base text-subtle">Try a sharper photo with the whole receipt in frame.</p>
            <Button size="lg" variant="outline" className="mt-6" onClick={() => setImportState("initial")}>
              Try again
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      {importState === "initial" && !hasReceipts && (
        <div className="mt-6 text-center">
          <Button
            variant="ghost"
            className="text-brand-text"
            onClick={() => {
              putReceipt(DEMO_RECEIPT)
              setImportState("done")
              setTimeout(() => onDone(DEMO_RECEIPT.id), 1200)
            }}
          >
            No receipt handy? Try a demo bill
          </Button>
        </div>
      )}
    </div>
  )
}
