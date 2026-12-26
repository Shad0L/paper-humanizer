import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from './button'
export function Modal({
  title,
  close,
  children,
  drawer = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  drawer?: boolean
}) {
  return (
    <Dialog.Root
      open
      onOpenChange={(value) => {
        if (!value) close()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay fixed inset-0 z-50 backdrop-blur-[2px]" />
        <Dialog.Content
          aria-describedby={undefined}
          className={
            'modal-surface fixed z-[55] flex flex-col shadow-xl ' +
            (drawer
              ? 'inset-y-0 right-0 w-[min(500px,100vw)]'
              : 'left-1/2 top-1/2 max-h-[91dvh] w-[min(600px,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 rounded-2xl')
          }
        >
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3.5 sm:px-6 sm:py-4">
            <Dialog.Title className="min-w-0 truncate text-lg font-semibold text-ink">
              {title}
            </Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" className="max-md:size-11" aria-label="关闭">
                <X />
              </Button>
            </Dialog.Close>
          </div>
          <div className="space-y-4 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
