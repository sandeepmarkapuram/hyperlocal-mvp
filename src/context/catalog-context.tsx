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
const productColumns = 'id,storeId:store_id,name,price,unit,category,image,inStock:in_stock'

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
      supabase.from('stores').select('id,name,category,distance,deliveryTime:delivery_time,rating,address,image,tags').order('id').returns<Store[]>(),
      supabase.from('products').select(productColumns).order('id').returns<Item[]>(),
    ])
    if (request !== version.current) return
    setLoading(false)
    if (s.error || p.error) {
      setReadError('Could not load the database catalog. Check the connection and catalog migration.')
      return
    }
    setReadError('')
    const seeded = s.data.length > 0
    setSeeded(seeded)
    setStores(seeded ? s.data : STORES)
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
    const { error } = await supabase.rpc('seed_catalog', {
      seed_stores: STORES.map(({ deliveryTime, ...s }) => ({ ...s, delivery_time: deliveryTime })),
      seed_products: ITEMS.map(({ storeId, inStock, ...p }) => ({ ...p, store_id: storeId, in_stock: inStock ?? true })),
    })
    if (error) throw new Error(error.message)
    await refresh()
  }
  async function update(id: string, patch: { price: number } | { inStock: boolean }) {
    setPending(prev => ({ ...prev, [id]: patch }))
    try {
      const fields = 'inStock' in patch ? { in_stock: patch.inStock } : patch
      const { error } = await supabase.from('products').update({ ...fields, updated_at: new Date().toISOString() }).eq('id', id).select('id').single()
      if (error) throw new Error(error.message)
      ++version.current
      setProducts(prev => prev.map(p => p.id === id ? { ...p, ...patch } : p))
      await refresh()
    } finally {
      setPending(prev => { const next = { ...prev }; delete next[id]; return next })
    }
  }
  async function addProduct({ storeId, ...input }: NewProduct) {
    const { error } = await supabase.from('products').insert({ ...input, id: 'prod-' + Date.now(), store_id: storeId, in_stock: true })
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
