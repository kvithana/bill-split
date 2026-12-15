"use client"

import { AlertCircle, Check } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { Toast, ToastDescription, ToastProvider, ToastTitle, ToastViewport } from "@/components/ui/toast"

/** A small slip that drops in from the top, says what happened, and goes. Swipe up to dismiss. */
export function Toaster() {
  const { toasts } = useToast()

  return (
    <ToastProvider swipeDirection="up" duration={2600}>
      {toasts.map(function ({ id, title, description, action, variant, ...props }) {
        const Icon = variant === "destructive" ? AlertCircle : Check
        return (
          <Toast key={id} variant={variant} duration={action ? 6000 : undefined} {...props}>
            <Icon aria-hidden className="h-4 w-4 shrink-0" />
            <div className="grid min-w-0 gap-1">
              {title && <ToastTitle className="text-[15px] font-medium leading-snug">{title}</ToastTitle>}
              {description && <ToastDescription className="text-sm opacity-90">{description}</ToastDescription>}
            </div>
            {action}
          </Toast>
        )
      })}
      <ToastViewport />
    </ToastProvider>
  )
}
