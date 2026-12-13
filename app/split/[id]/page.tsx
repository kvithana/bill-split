import { notFound, redirect } from "next/navigation"
import { isValidToken } from "@/lib/id"

/** Links sent before share links moved to /s/{key}. */
export default async function LegacySplitPage({ searchParams }: { searchParams: Promise<{ key?: string | string[] }> }) {
  const { key } = await searchParams
  if (typeof key === "string" && isValidToken(key)) redirect(`/s/${key}`)
  notFound()
}
