import { EmptyState } from "@/components/empty-state"
import { FileQuestion } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Metadata } from "next"

export const metadata: Metadata = {
  title: "Uh oh",
  description: "The page you're looking for doesn't exist or has been moved.",
}

export default function NotFound() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-page px-6">
      <div className="text-center">
        <EmptyState
          icon={<FileQuestion className="h-10 w-10 text-brand-text" />}
          title="Uh oh"
          description="The path you're looking for doesn't exist or has been moved."
          delay={0.2}
        />
      </div>
    </div>
  )
}
