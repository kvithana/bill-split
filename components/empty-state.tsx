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
  icon = <Receipt className="h-10 w-10 text-brand-text" />,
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
      className="flex flex-col items-center justify-center text-center w-full h-full"
    >
      <div className="mb-4 rounded-full bg-zone p-4">{icon}</div>
      <h2 className="mb-1 font-display text-[22px] font-semibold">{title}</h2>
      {description && <p className="max-w-sm text-base text-subtle">{description}</p>}
    </motion.div>
  )
}
