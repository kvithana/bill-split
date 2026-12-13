import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap font-mono font-semibold uppercase tracking-[0.06em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-page active:translate-y-px disabled:pointer-events-none disabled:opacity-40 [&_svg]:pointer-events-none [&_svg]:size-[18px] [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        // Reversed print: a solid black block with paper-coloured letters.
        default: "bg-ink text-page hover:bg-ink/85",
        destructive: "bg-danger text-page hover:bg-danger/90",
        outline: "border-2 border-ink bg-transparent text-ink hover:bg-ink/5",
        secondary: "border-2 border-ink/15 bg-zone text-ink hover:border-ink/30",
        ghost: "text-ink hover:bg-ink/5",
        link: "normal-case tracking-normal text-brand-text underline underline-offset-4",
      },
      // 44px is the smallest touch target (Apple HIG, WCAG 2.5.5).
      size: {
        default: "h-11 px-5 text-sm",
        sm: "h-11 px-3.5 text-[13px]",
        lg: "h-12 px-6 text-[15px]",
        icon: "h-11 w-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    return (
      <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
