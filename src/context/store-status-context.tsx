'use client'

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { supabase } from '@/lib/supabase'

export const BUSY_MESSAGE = 'Merchant is busy and not accepting orders'
type StatusMap = Record<string, boolean>
type StoreStatus = {
  ready: boolean
  isStoreActive: (storeId: string) => boolean
  setStoreActive: (storeId: string, isActive: boolean) => Promise<void>
}
const Context = createContext<StoreStatus | null>(null)

export function StoreStatusProvider({ children }: { children: ReactNode }) {
  const [statusMap, setStatusMap] = useState<StatusMap>({})
  const [pending, setPending] = useState<StatusMap>({})
  const [ready, setReady] = useState(false)
  const version = useRef(0)

  useEffect(() => {
    let disposed = false
    async function refresh() {
      const request = ++version.current
      const { data, error } = await supabase.from('store_status').select('store_id, is_active')
      if (disposed || request !== version.current) return
      setReady(!error)
      if (!error) setStatusMap(Object.fromEntries(data.map(row => [row.store_id, row.is_active])))
    }
    void refresh()
    const channel = supabase.channel('store-availability')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'store_status' }, refresh)
      .subscribe(status => { if (status === 'SUBSCRIBED') void refresh() })
    window.addEventListener('focus', refresh)
    return () => {
      disposed = true
      window.removeEventListener('focus', refresh)
      void supabase.removeChannel(channel)
    }
  }, [])

  async function setStoreActive(storeId: string, isActive: boolean) {
    setPending(prev => ({ ...prev, [storeId]: isActive }))
    try {
      const { error } = await supabase.from('store_status').upsert({
        store_id: storeId, is_active: isActive, updated_at: new Date().toISOString(),
      }, { onConflict: 'store_id' })
      if (error) throw error
      setStatusMap(prev => ({ ...prev, [storeId]: isActive }))
    } finally {
      setPending(prev => {
        const next = { ...prev }
        delete next[storeId]
        return next
      })
    }
  }

  return <Context.Provider value={{ ready, isStoreActive: id => pending[id] ?? statusMap[id] ?? true, setStoreActive }}>{children}</Context.Provider>
}

export function useStoreStatus() {
  const context = useContext(Context)
  if (!context) throw new Error('useStoreStatus requires StoreStatusProvider')
  return context
}
