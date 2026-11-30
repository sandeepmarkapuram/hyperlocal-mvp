import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

type Notification = { type: 'success' | 'erased' | 'error'; message: string }
const Context = createContext<((notification: Notification) => void) | null>(null)
const colors = { success: 'bg-emerald-600', erased: 'bg-amber-600', error: 'bg-rose-600' }

export function MerchantNotifications({ children }: { children: ReactNode }) {
  const [notification, setNotification] = useState<Notification | null>(null)
  useEffect(() => {
    if (!notification) return
    const timer = window.setTimeout(() => setNotification(null), 4000)
    return () => window.clearTimeout(timer)
  }, [notification])

  return <Context.Provider value={setNotification}>
    {notification && <div className={`sticky top-2 z-40 mb-3 flex items-center justify-between gap-3 rounded-xl px-4 py-3 font-semibold text-white shadow-lg ${colors[notification.type]}`}>
      <span role={notification.type === 'error' ? 'alert' : 'status'}>{notification.message}</span>
      <button type="button" aria-label="Dismiss notification" className="px-2 text-xl" onClick={() => setNotification(null)}>×</button>
    </div>}
    {children}
  </Context.Provider>
}

export function useMerchantNotification() {
  const notify = useContext(Context)
  if (!notify) throw new Error('MerchantNotifications is required.')
  return notify
}