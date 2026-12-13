import { notFound } from "next/navigation"
import { BillPage } from "@/components/bill/bill-page"

export default async function ViewPage({ searchParams }: { searchParams: Promise<{ id?: string | string[] }> }) {
  const { id } = await searchParams
  if (typeof id !== "string" || !id) notFound()
  return <BillPage source={{ kind: "device", id }} />
}
