import type { Metadata } from "next"
import { receipts } from "@/lib/server/receipt-repository"
import { computeSplit } from "@/lib/split/engine"
import { formatMoney } from "@/lib/currency"
import { isValidToken } from "@/lib/id"
import { BillPage } from "@/components/bill/bill-page"

type Props = { params: Promise<{ key: string }>; searchParams: Promise<{ as?: string | string[] }> }

// Link previews in group chats: say where and how much, never who had what.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { key } = await params
  const fallback: Metadata = { title: "Split a bill", description: "Tap what you had and see what you owe." }
  if (!isValidToken(key)) return fallback
  try {
    const receipt = await receipts.getByShareKey(key)
    if (!receipt) return { title: "Bill not found", description: "This link has expired or was reset." }
    const venue = receipt.metadata.businessName || receipt.billName || "a bill"
    const total = formatMoney(computeSplit(receipt).totalInCents, receipt.metadata.currency)
    const description = `Split ${total} at ${venue}. Tap what you had and see what you owe.`
    return {
      title: `Split ${venue}`,
      description,
      openGraph: { title: `Split ${venue}`, description, images: [{ url: "/og_image.png", width: 1200, height: 630 }] },
      twitter: { card: "summary_large_image", title: `Split ${venue}`, description, images: ["/og_image.png"] },
      robots: { index: false, follow: false },
    }
  } catch {
    return fallback
  }
}

export default async function SharedBillPage({ params, searchParams }: Props) {
  const { key } = await params
  const { as } = await searchParams
  return <BillPage source={{ kind: "link", shareKey: key }} invitedAs={typeof as === "string" ? as : null} />
}
