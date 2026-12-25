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
        <Dialog.Overlay className="modal-overlay fixed inset-0 z-30 backdrop-blur-[2px]" />
        <Dialog.Content
          aria-describedby={undefined}
          className={
            'modal-surface fixed z-40 flex flex-col shadow-xl ' +
            (drawer
              ? 'inset-y-0 right-0 w-[min(500px,100%)]'
              : 'left-1/2 top-1/2 max-h-[91dvh] w-[min(600px,94vw)] -translate-x-1/2 -translate-y-1/2 rounded-2xl')
          }
        >
          <div className="flex items-center justify-between border-b border-line px-6 py-4">
            <Dialog.Title className="text-lg font-semibold text-ink">{title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="关闭">
                <X />
              </Button>
            </Dialog.Close>
          </div>
          <div className="space-y-4 overflow-y-auto p-6">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
