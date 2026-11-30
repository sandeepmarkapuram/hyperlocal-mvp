'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ITEMS, STORES, type Item, type Store } from '@/data/mockData'
import { supabase } from '@/lib/supabase'

type NewProduct = Pick<Item, 'storeId' | 'name' | 'price' | 'unit' | 'category'>
type Catalog = {
  stores: Store[]; products: Item[]; loading: boolean; isSeeded: boolean; readError: string
  seedCatalogFromMock(): Promise<void>
  toggleProductStock(id: string, inStock: boolean): Promise<void>
  updateProductPrice(id: string, price: number): Promise<void>
  addProduct(input: NewProduct): Promise<void>
}
const Context = createContext<Catalog | null>(null)
type StoreRow = Pick<Store, 'id' | 'name' | 'category' | 'rating' | 'deliveryTime' | 'distance'> & { minOrder: number }
const storeColumns = 'id,name,category,rating,deliveryTime:delivery_time,distance,minOrder:min_order'
const productColumns = 'id,storeId:store_id,name,price,unit,category,inStock:in_stock,image:image_url'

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
      supabase.from('products').select(productColumns).order('id').returns<Item[]>(),
    ])
    if (request !== version.current) return
    setLoading(false)
    if (s.error || p.error) {
      setReadError([s.error && `Stores: ${s.error.message}`, p.error && `Products: ${p.error.message}`].filter(Boolean).join('; '))
      return
    }
    setReadError('')
    const seeded = s.data.length > 0 && p.data.length > 0
    setSeeded(seeded)
    setStores(seeded ? s.data.map(row => {
      const demo = STORES.find(store => store.id === row.id)
      return { ...row, address: demo?.address ?? '', image: demo?.image ?? '🏪', tags: demo?.tags ?? [] }
    }) : STORES)
    setProducts(seeded ? p.data : ITEMS)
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
    const s = await supabase.from('stores').upsert(STORES.map(({ id, name, category, rating, deliveryTime, distance }) =>
      ({ id, name, category, rating, delivery_time: deliveryTime, distance, min_order: 0 })), options)
    if (s.error) throw new Error(`Sync stores: ${s.error.message}`)
    const p = await supabase.from('products').upsert(ITEMS.map(({ id, storeId, name, price, unit, category, inStock, image }) =>
      ({ id, store_id: storeId, name, price, unit, category, in_stock: inStock, image_url: image })), options)
    if (p.error) throw new Error(`Sync products: ${p.error.message}`)
    await refresh()
  }
  async function update(id: string, patch: { price: number } | { inStock: boolean }) {
    setPending(prev => ({ ...prev, [id]: patch }))
    try {
      const fields = 'inStock' in patch ? { in_stock: patch.inStock } : patch
      const { error } = await supabase.from('products').update(fields).eq('id', id).select('id').single()
      if (error) throw new Error(error.message)
      ++version.current
      setProducts(prev => prev.map(p => p.id === id ? { ...p, ...patch } : p))
      await refresh()
    } finally {
      setPending(prev => { const next = { ...prev }; delete next[id]; return next })
    }
  }
  async function addProduct({ storeId, ...input }: NewProduct) {
    const { error } = await supabase.from('products').insert({ ...input, id: 'prod-' + Date.now(), store_id: storeId, in_stock: true, image_url: '📦' })
    if (error) throw new Error(error.message)
    await refresh()
  }
  return <Context.Provider value={{ stores, products: products.map(p => pending[p.id] ? { ...p, ...pending[p.id] } : p), loading, isSeeded, readError,
    seedCatalogFromMock, addProduct, updateProductPrice: (id, price) => update(id, { price }), toggleProductStock: (id, inStock) => update(id, { inStock }) }}>{children}</Context.Provider>
}
export function useCatalog() {
  const catalog = useContext(Context)
  if (!catalog) throw new Error('useCatalog requires CatalogProvider')
  return catalog
}
