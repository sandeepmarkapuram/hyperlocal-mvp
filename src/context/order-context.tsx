'use client'

import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react'
import { Order, OrderStatus, type OrderItem } from '@/data/mockData'
import { supabase } from '@/lib/supabase'
import { useCatalog } from './catalog-context'

interface OrderContextValue {
  orders: Order[]
  placeOrder: (input: Omit<Order, 'id' | 'status' | 'createdAt'>) => Promise<void>
  updateOrderStatus: (id: string, status: OrderStatus) => void
}

const OrderContext = createContext<OrderContextValue | null>(null)

// Shape of a row in the public.orders table (snake_case columns).
interface OrderRow {
  id: string
  store_id: string
  store_name: string
  customer_name: string
  phone: string
  address: string
  payment_mode: 'upi' | 'cod'
  items: OrderItem[]
  subtotal: number
  total: number
  delivery_fee: number
  status: OrderStatus
  created_at: string
  // The auth user who placed the order (null for guest orders).
  user_id?: string
}

const toOrder = (row: OrderRow): Order => ({
  id: row.id,
  storeId: row.store_id,
  storeName: row.store_name,
  customerName: row.customer_name,
  phone: row.phone,
  address: row.address,
  paymentMode: row.payment_mode,
  items: row.items,
  total: row.total,
  status: row.status,
  createdAt: row.created_at,
  userId: row.user_id,
})

const toOrderRow = (order: Order): OrderRow => ({
  id: order.id,
  store_id: order.storeId,
  store_name: order.storeName,
  customer_name: order.customerName,
  phone: order.phone,
  address: order.address,
  payment_mode: order.paymentMode,
  items: order.items,
  subtotal: order.total,
  total: order.total,
  status: order.status,
  created_at: order.createdAt,
  // Guest orders (placed while logged out) omit user_id (stored as NULL).
  user_id: order.userId,
  // The orders table keeps a delivery_fee column that the client Order type
  // does not expose; default to 0 on insert.
  delivery_fee: 0,
})

export function OrderProvider({ children }: { children: ReactNode }) {
  const [orders, setOrders] = useState<Order[]>([])
  const { refreshCatalog } = useCatalog()

  // Fetch existing orders from Supabase on mount.
  useEffect(() => {
    let mounted = true

    const fetchOrders = async () => {
      const { data, error } = await supabase
        .from<'orders', OrderRow>('orders')
        .select('*')
        .order('created_at', { ascending: false })

      if (error) {
        console.error('Failed to fetch orders', error)
      } else if (mounted) {
        setOrders((data ?? []).map(toOrder))
      }
    }

    fetchOrders()

    return () => {
      mounted = false
    }
  }, [])

  // Subscribe to live changes so orders placed or updated on another device
  // appear immediately without a refresh.
  useEffect(() => {
    const channel = supabase
      .channel('orders-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        (payload: { eventType: string; new: unknown; old: unknown }) => {
          if (payload.eventType === 'INSERT') {
            const row = payload.new as OrderRow | null
            if (!row) return
            // Ignore inserts for orders we already added optimistically.
            setOrders((prev) =>
              prev.some((o) => o.id === row.id) ? prev : [toOrder(row), ...prev]
            )
          } else if (payload.eventType === 'UPDATE') {
            const row = payload.new as OrderRow | null
            if (!row) return
            setOrders((prev) => prev.map((o) => (o.id === row.id ? toOrder(row) : o)))
          } else if (payload.eventType === 'DELETE') {
            const row = payload.old as OrderRow | null
            if (!row) return
            setOrders((prev) => prev.filter((o) => o.id !== row.id))
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [])

  const placeOrder = useCallback(
    async (input: Omit<Order, 'id' | 'status' | 'createdAt'>) => {
      const id = 'ORD-' + Date.now()
      const createdAt = new Date().toISOString()
      const order: Order = { ...input, id, status: 'received', createdAt }
      const requested = new Map<string, { name: string; qty: number }>()
      for (const { productId, qty, name } of input.items) {
        if (!productId || !Number.isSafeInteger(qty) || qty <= 0) throw new Error('Invalid order item.')
        requested.set(productId, { name, qty: (requested.get(productId)?.qty ?? 0) + qty })
      }
      if (!requested.size) throw new Error('Your cart is empty.')
      const { data, error: readError } = await supabase.from('products').select('id,stock_qty')
        .eq('store_id', input.storeId).in('id', [...requested.keys()])
      if (readError) throw new Error('Could not verify stock. Please try again.')
      const stock = new Map((data ?? []).map(row => [row.id, row.stock_qty]))
      const shortage = (name: string) => new Error(`Sorry, ${name} is out of stock or has insufficient quantity.`)
      for (const [productId, item] of requested) {
        if ((stock.get(productId) ?? 0) < item.qty) {
          void refreshCatalog()
          throw shortage(item.name)
        }
      }
      // maintain_order_stock calls adjust_product_stock inside this transaction;
      // it is the final guard if another checkout wins after the preflight read.
      const { error } = await supabase.from('orders').insert(toOrderRow(order))
      if (error) {
        const unavailable = input.items.find(item => error.message === `Stock unavailable for product ${item.productId}`)
        if (unavailable) { void refreshCatalog(); throw shortage(unavailable.name) }
        throw new Error(error.message)
      }
      setOrders(prev => prev.some(o => o.id === id) ? prev : [order, ...prev])
      await refreshCatalog()
    },
    [refreshCatalog]
  )

  const updateOrderStatus = useCallback(
    async (id: string, status: OrderStatus) => {
      // Restock only on a committed transition to cancelled (database trigger).
      const { data, error } = await supabase.from('orders').update({ status }).eq('id', id)
        .neq('status', 'cancelled').select('id').maybeSingle()
      if (error) console.error('Failed to update order status', error)
      if (data) setOrders(prev => prev.map(o => o.id === id ? { ...o, status } : o))
      if (data && status === 'cancelled') await refreshCatalog()
    },
    [refreshCatalog]
  )

  return (
    <OrderContext.Provider value={{ orders, placeOrder, updateOrderStatus }}>
      {children}
    </OrderContext.Provider>
  )
}

export const useOrders = () => {
  const ctx = useContext(OrderContext)
  if (!ctx) throw new Error('useOrders must be used within an OrderProvider')
  return ctx
}