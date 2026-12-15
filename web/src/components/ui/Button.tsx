import type { ComponentProps } from "react";
import { Button as ShadcnButton, buttonVariants } from "@/components/shadcn/button";
import { cn } from "@/lib/utils";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

// Map our variant names onto the shadcn button variants
// (restyled to match in components/shadcn/button.tsx).
const VARIANT_MAP = {
  primary: "default",
  secondary: "secondary",
  ghost: "ghost",
  danger: "destructive",
} as const;

/**
 * Shared button class string so links styled as buttons (<Link>, <a>) can match
 * the real <Button> without duplicating Tailwind.
 */
export function buttonClasses(variant: ButtonVariant = "primary", className?: string): string {
  return cn(buttonVariants({ variant: VARIANT_MAP[variant] }), className);
}

export default function Button({
  variant = "primary",
  type = "button",
  ...props
}: Omit<ComponentProps<typeof ShadcnButton>, "variant"> & { variant?: ButtonVariant }) {
  return <ShadcnButton variant={VARIANT_MAP[variant]} type={type} {...props} />;
}
