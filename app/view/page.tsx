import { Suspense } from "react"
import { BillLoading } from "@/components/bill/bill-page"
import { DeviceBill } from "@/components/bill/device-bill"

export default function ViewPage() {
  return (
    <Suspense fallback={<BillLoading />}>
      <DeviceBill />
    </Suspense>
  )
}
