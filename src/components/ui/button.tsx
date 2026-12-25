import type { ComponentProps } from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'
const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-45 focus-visible:ring-2 focus-visible:ring-indigo-400 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default:
          'bg-[var(--color-primary)] text-white shadow-xs hover:bg-[var(--color-primary-hover)]',
        outline:
          'border border-[var(--color-line)] bg-[var(--bg-surface)] text-[var(--color-ink)] hover:bg-[var(--bg-hover)] shadow-xs',
        ghost: 'hover:bg-[var(--color-soft)] hover:text-[var(--color-primary)] text-[var(--color-muted)]',
        secondary:
          'bg-[var(--color-soft)] text-[var(--color-primary)] hover:bg-[var(--bg-soft-hover)]',
        danger:
          'bg-[var(--badge-red-text)] text-white shadow-xs hover:opacity-90',
      },
      size: {
        default: 'h-9 px-4',
        sm: 'h-8 px-3 text-[13px]',
        icon: 'size-8',
        tiny: 'h-7 px-2 text-xs',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
)
export function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : 'button'
  return (
    <Comp data-slot="button" className={cn(buttonVariants({ variant, size, className }))} {...props} />
  )
}
