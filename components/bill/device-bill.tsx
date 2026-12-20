"use client"

import { notFound, useSearchParams } from "next/navigation"
import { BillPage } from "./bill-page"

/**
 * A bill kept on this device, by `?id=`. The id is read in the browser, so /view is one
 * page for every bill and opens offline from the app's cache.
 */
export function DeviceBill() {
  const id = useSearchParams().get("id")
  if (!id) notFound()
  return <BillPage key={id} source={{ kind: "device", id }} />
}
