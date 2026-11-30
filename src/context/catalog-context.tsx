'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ITEMS, STORES, type Item, type Store } from '@/data/mockData'
import { supabase } from '@/lib/supabase'

type NewProduct = Pick<Item, 'storeId' | 'name' | 'price' | 'unit' | 'category'> & { stockQty?: number }
type ProductRow = Omit<Item, 'inStock' | 'stockQty'> & { stock_qty: number | null; in_stock: boolean }
function normalizeQty(qty: number) {
  if (!Number.isFinite(qty)) throw new Error('Enter a valid stock quantity.')
  return Math.max(0, Math.floor(qty))
}
type MerchantInput = {
  name: string; category: string; ownerName: string; phone: string; upiId?: string
  deliveryTime: string; distance: string; minOrder: number; pin: string
}
type Catalog = {
  refreshCatalog(): Promise<void>
  removeStore(activeStoreId: string, adminPin: string, storeId: string): Promise<void>
  updateStoreProfile(storeId: string, input: StoreProfile, activeStoreId: string, pin: string): Promise<void>
  onboardStore(input: MerchantInput): Promise<{ id: string; pin: string }>
  updateStorePin(storeId: string, newPin: string): Promise<void>
  stores: Store[]; products: Item[]; loading: boolean; isSeeded: boolean; readError: string
  seedCatalogFromMock(): Promise<void>
  updateProductStockQty(id: string, newQty: number): Promise<void>
  adjustProductStock(id: string, delta: number): Promise<void>
  updateProductPrice(id: string, price: number): Promise<void>
  addProduct(input: NewProduct): Promise<void>
}
const Context = createContext<Catalog | null>(null)
export type StoreProfile = Pick<MerchantInput, 'name' | 'ownerName' | 'phone' | 'deliveryTime' | 'minOrder'> & { upiId: string }
type StoreRow = Pick<Store, 'id' | 'name' | 'category' | 'rating' | 'deliveryTime' | 'distance'> & { minOrder: number }
const storeColumns = 'id,name,category,rating,deliveryTime:delivery_time,distance,minOrder:min_order'
const productColumns = 'id,storeId:store_id,name,price,unit,category,stock_qty,in_stock,image:image_url'

export function CatalogProvider({ children }: { children: ReactNode }) {
  const [stores, setStores] = useState(STORES)
  const [products, setProducts] = useState(ITEMS)
  const [pending, setPending] = useState<Record<string, Partial<Item>>>({})
  const [isSeeded, setSeeded] = useState(false)
  const [loading, setLoading] = useState(true)
  const [readError, setReadError] = useState('')
  const version = useRef(0)
  const refresh = useCallback(async () => {
    const request = ++version.current
    const [s, p] = await Promise.all([
      supabase.from('stores').select(storeColumns).order('id').returns<StoreRow[]>(),
      supabase.from('products').select(productColumns).order('id').returns<ProductRow[]>(),
    ])
    if (request !== version.current) return
    setLoading(false)
    if (s.error || p.error) {
      setReadError([s.error && `Stores: ${s.error.message}`, p.error && `Products: ${p.error.message}`].filter(Boolean).join('; '))
      return
    }
    setReadError('')
    setSeeded(s.data.length > 0)
    setStores(s.data.map(row => {
      const demo = STORES.find(store => store.id === row.id)
      return { ...row, address: demo?.address ?? '', image: demo?.image ?? '🏪', tags: demo?.tags ?? [] }
    }))
    setProducts(p.data.map(({ stock_qty, in_stock, ...row }) => {
      const stockQty = stock_qty ?? (in_stock ? 20 : 0)
      return { ...row, stockQty, inStock: stockQty > 0 }
    }))
  }, [])
  useEffect(() => {
    const initialRead = window.setTimeout(refresh, 0)
    const channel = supabase.channel('live-catalog')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stores' }, refresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, refresh)
      .subscribe(status => { if (status === 'SUBSCRIBED') void refresh() })
    window.addEventListener('focus', refresh)
    return () => { window.clearTimeout(initialRead); window.removeEventListener('focus', refresh); void supabase.removeChannel(channel) }
  }, [refresh])

  async function seedCatalogFromMock() {
    // Seed parents first. Retrying after a partial sync must not overwrite edits.
    const options = { onConflict: 'id', ignoreDuplicates: true }
    const s = await supabase.from('stores').upsert(STORES.map(({ id, name, category, rating, deliveryTime, distance, address, image, tags }, idx) =>
      ({ id, name, category, rating, delivery_time: deliveryTime, distance, address, image, tags, min_order: 0, pin: String(idx + 1).repeat(4) })), options)
    if (s.error) throw new Error(`Sync stores: ${s.error.message}`)
    const p = await supabase.from('products').upsert(ITEMS.map(({ id, storeId, name, price, unit, category, image }) =>
      ({ id, store_id: storeId, name, price, unit, category, stock_qty: 20, in_stock: true, image_url: image })), options)
    if (p.error) throw new Error(`Sync products: ${p.error.message}`)
    await refresh()
  }
  async function onboardStore(input: MerchantInput) {
    if (!/^\d{4}$/.test(input.pin)) throw new Error('Enter a 4-digit PIN.')
    const id = 'store-' + Date.now()
    const { error } = await supabase.rpc('onboard_store', {
      p_id: id, p_name: input.name, p_category: input.category, p_owner_name: input.ownerName,
      p_phone: input.phone, p_upi_id: input.upiId || null, p_delivery_time: input.deliveryTime,
      p_distance: input.distance, p_min_order: input.minOrder, p_pin: input.pin,
    })
    if (error) throw new Error(error.message)
    await refresh()
    return { id, pin: input.pin }
  }
  async function updateStorePin(storeId: string, newPin: string) {
    if (!/^\d{4}$/.test(newPin)) throw new Error('Enter a 4-digit PIN.')
    const { error } = await supabase.from('stores').update({ pin: newPin }).eq('id', storeId).select('id').single()
    if (error) throw new Error(error.message)
    setStores(prev => prev.map(store => store.id === storeId ? { ...store, pin: newPin } : store))
  }
  async function removeStore(activeStoreId: string, adminPin: string, storeId: string): Promise<void> {
    const { error } = await supabase.rpc('remove_store_with_pin', {
      p_active_store_id: activeStoreId, p_pin: adminPin, p_store_id: storeId,
    })
    if (error) throw new Error(error.message)
    ++version.current
    setStores(prev => prev.filter(store => store.id !== storeId))
    setProducts(prev => prev.filter(product => product.storeId !== storeId))
    void refresh()
  }
  async function updateStoreProfile(storeId: string, input: StoreProfile, activeStoreId: string, pin: string) {
    const { name, ownerName, phone, upiId, deliveryTime, minOrder } = input
    const { error } = await supabase.rpc('update_store_profile_with_pin', { p_active_store_id: activeStoreId, p_pin: pin, p_store_id: storeId, p_name: name,
      p_owner_name: ownerName, p_phone: phone, p_upi_id: upiId, p_delivery_time: deliveryTime, p_min_order: minOrder })
    if (error) throw new Error(error.message)
    ++version.current
    setStores(prev => prev.map(store => store.id === storeId ? { ...store, name, deliveryTime, minOrder } : store))
    await refresh()
  }
  async function update(id: string, patch: { price: number } | { stockQty: number; inStock: boolean }) {
    setPending(prev => ({ ...prev, [id]: patch }))
    try {
      const fields = 'stockQty' in patch ? { stock_qty: patch.stockQty, in_stock: patch.inStock, updated_at: new Date().toISOString() } : patch
      const { error } = await supabase.from('products').update(fields).eq('id', id).select('id').single()
      if (error) throw new Error(error.message)
      ++version.current
      setProducts(prev => prev.map(p => p.id === id ? { ...p, ...patch } : p))
      await refresh()
    } finally {
      setPending(prev => { const next = { ...prev }; delete next[id]; return next })
    }
  }
  async function updateProductStockQty(id: string, newQty: number) {
    const stockQty = normalizeQty(newQty)
    await update(id, { stockQty, inStock: stockQty > 0 })
  }
  async function adjustProductStock(id: string, delta: number) {
    if (!Number.isSafeInteger(delta)) throw new Error('Enter a whole-number adjustment.')
    const { data, error } = await supabase.rpc('adjust_product_stock', { p_product_id: id, p_delta: delta })
    if (error?.code === 'PGRST202') {
      const product = products.find(p => p.id === id)
      if (!product) throw new Error('Product not found.')
      return updateProductStockQty(id, product.stockQty + delta)
    }
    if (error) throw new Error(error.message)
    if (typeof data !== 'number') throw new Error('Invalid stock quantity returned.')
    ++version.current
    setProducts(prev => prev.map(p => p.id === id ? { ...p, stockQty: data, inStock: data > 0 } : p))
    await refresh()
  }
  async function addProduct({ storeId, stockQty = 20, ...input }: NewProduct) {
    const safeQty = normalizeQty(stockQty)
    const { error } = await supabase.from('products').insert({ ...input, id: 'prod-' + Date.now(), store_id: storeId, stock_qty: safeQty, in_stock: safeQty > 0, image_url: '📦' })
    if (error) throw new Error(error.message)
    await refresh()
  }
  return <Context.Provider value={{ stores, products: products.map(p => pending[p.id] ? { ...p, ...pending[p.id] } : p), loading, isSeeded, readError,
    refreshCatalog: refresh, removeStore, updateStoreProfile, onboardStore, updateStorePin, seedCatalogFromMock, addProduct, updateProductPrice: (id, price) => update(id, { price }), updateProductStockQty, adjustProductStock }}>{children}</Context.Provider>
}
export function useCatalog() {
  const catalog = useContext(Context)
  if (!catalog) throw new Error('useCatalog requires CatalogProvider')
  return catalog
}
