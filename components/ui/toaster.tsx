'use client'

import { useToast } from '@/hooks/use-toast'
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from '@/components/ui/toast'

export function Toaster() {
  const { toasts } = useToast()

  // Sort toasts to prioritize destructive (invalid image) toasts
  const sortedToasts = [...toasts].sort((a, b) => {
    // Destructive toasts (invalid images) should appear first
    if (a.variant === 'destructive' && b.variant !== 'destructive') return -1
    if (a.variant !== 'destructive' && b.variant === 'destructive') return 1
    return 0
  })

  return (
    <ToastProvider>
      {sortedToasts.map(function ({ id, title, description, action, ...props }) {
        return (
          <Toast key={id} {...props}>
            <div className="grid gap-1">
              {title && <ToastTitle>{title}</ToastTitle>}
              {description && (
                <ToastDescription>{description}</ToastDescription>
              )}
            </div>
            {action}
            <ToastClose />
          </Toast>
        )
      })}
      <ToastViewport />
    </ToastProvider>
  )
}
