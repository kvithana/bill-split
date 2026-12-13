"use client"
import { motion } from "framer-motion"
import { Receipt } from "lucide-react"

interface EmptyStateProps {
  icon?: React.ReactNode
  title: string
  description?: string
  delay?: number
}

export function EmptyState({
  icon = <Receipt className="h-10 w-10" />,
  title,
  description,
  delay = 0,
}: EmptyStateProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      transition={{ delay }}
      className="paper-shadow w-full max-w-sm"
    >
      <div className="paper torn-both flex flex-col items-center px-6 py-12 text-center">
        <div className="mb-4">{icon}</div>
        <h2 className="mb-1 font-display text-xl font-bold">{title}</h2>
        {description && <p className="text-sm text-subtle">{description}</p>}
      </div>
    </motion.div>
  )
}
