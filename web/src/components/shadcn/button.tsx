import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "@/lib/utils"

// Button styling: pink (primary) is the only main-action colour,
// 2px borders, uppercase tracking, rounded-lg. Mirrors the original ui/Button
// look; focus-visible rings + Slot/asChild come from shadcn for free.
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border-2 text-sm uppercase tracking-wide transition outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "border-primary bg-primary font-black text-primary-fg hover:bg-tint-pink",
        secondary:
          "border-white/15 bg-control font-bold text-gray-200 hover:border-white/30 hover:bg-control-hover",
        ghost:
          "border-white/10 bg-transparent font-bold text-gray-300 hover:border-white/30 hover:text-white",
        destructive:
          "border-red-500/50 bg-red-500/10 font-bold text-red-200 hover:bg-red-500/20",
        outline:
          "border-white/15 bg-transparent font-bold text-gray-200 hover:bg-control hover:text-white",
        link: "border-transparent bg-transparent font-bold text-tint-teal underline-offset-4 hover:underline",
      },
      size: {
        default: "px-5 py-3",
        sm: "px-3 py-2 text-xs",
        lg: "px-6 py-3.5 text-base",
        icon: "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
