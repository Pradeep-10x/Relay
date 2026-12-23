'use client'

import { createContext, useContext, useEffect, useState } from 'react'
import { CircleAlert, CircleCheck, X } from 'lucide-react'

type Toast = { text: string; type: 'success' | 'error' }
const ToastContext = createContext<(toast: Toast | null) => void>(() => {})
export const useToast = () => useContext(ToastContext)

export default function Providers({ children }: { children: React.ReactNode }) {
  const [toast, notify] = useState<Toast | null>(null)

  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div className="pointer-events-none fixed inset-x-3 bottom-[max(1rem,env(safe-area-inset-bottom))] z-[200] sm:left-auto sm:right-6 sm:bottom-6 sm:w-96">
        <div role="status" aria-atomic="true">
          {toast?.type === 'success' && <ToastCard key={toast.text} toast={toast} dismiss={notify} />}
        </div>
        <div role="alert" aria-atomic="true">
          {toast?.type === 'error' && <ToastCard key={toast.text} toast={toast} dismiss={notify} />}
        </div>
      </div>
    </ToastContext.Provider>
  )
}

function ToastCard({ toast, dismiss }: { toast: Toast; dismiss: (value: null) => void }) {
  const error = toast.type === 'error'
  const Icon = error ? CircleAlert : CircleCheck
  const [paused, setPaused] = useState(false)
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    if (paused || focused) return
    const timer = window.setTimeout(() => dismiss(null), error ? 8000 : 4000)
    return () => window.clearTimeout(timer)
  }, [dismiss, error, paused, focused, toast])

  return (
    <div
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onKeyDown={event => { if (event.key === 'Escape') dismiss(null) }}
      className="pointer-events-auto flex items-center gap-3 rounded-lg border border-zinc-200 bg-white py-2 pl-4 pr-2 text-sm font-medium leading-relaxed text-zinc-900 shadow-lg motion-safe:animate-[toast-enter_160ms_ease-out]"
    >
      <Icon size={19} aria-hidden className={error ? 'shrink-0 text-rose-700' : 'shrink-0 text-emerald-700'} />
      <span className="min-w-0 flex-1 break-words">{toast.text}</span>
      <button type="button" onClick={() => dismiss(null)} aria-label="Dismiss notification"
        className="grid size-10 shrink-0 place-items-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-2">
        <X size={16} aria-hidden />
      </button>
    </div>
  )
}
