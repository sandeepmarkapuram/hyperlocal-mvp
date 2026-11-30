'use client'

import { useState, type FormEvent } from 'react'
import { useCatalog } from '@/context/catalog-context'
import type { Item } from '@/data/mockData'
import { useMerchantNotification } from './merchant-notifications'

const field = 'rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm min-w-0'
const action = 'rounded-lg bg-green-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50'

function useAction() {
  const notify = useMerchantNotification()
  const [busy, setBusy] = useState(false)
  async function run(work: () => Promise<void>, reportSaved = true) {
    setBusy(true)
    try {
      await work()
      if (reportSaved) notify({ type: 'success', message: 'Saved: Inventory updated.' })
    }
    catch (e) { notify({ type: 'error', message: e instanceof Error ? e.message : 'Could not save. Please try again.' }) }
    finally { setBusy(false) }
  }
  return { busy, run }
}

function InventoryCard({ product, storeName }: { product: Item; storeName?: string }) {
  const { adjustProductStock, updateProductStockQty, updateProductPrice } = useCatalog()
  const [stock, setStock] = useState<string | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const { busy, run } = useAction()
  return <article className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
    <h3 className="font-semibold">{product.image} {product.name}</h3>
    <p className="text-xs text-slate-600">{[storeName, product.unit, product.category].filter(Boolean).join(' · ')}</p>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <form className="flex items-center gap-2" onSubmit={e => {
        e.preventDefault()
        if (draft !== null) void run(async () => { await updateProductPrice(product.id, Number(draft)); setDraft(null) })
      }}>
        <label>₹ <input aria-label={`Price for ${product.name}`} className={`${field} w-24`} type="number" min="0" step="0.01" required disabled={busy}
          value={draft ?? product.price} onChange={e => setDraft(e.target.value)} /></label>
        {draft !== null && Number(draft) !== product.price && <button disabled={busy} className={action}>Save</button>}
      </form>
      <span className={`rounded-full px-3 py-1 text-xs font-semibold ${product.inStock ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
        Stock: {product.stockQty}{!product.inStock && ' · Out of Stock'}
      </span>
      <form className="flex items-center gap-2" onSubmit={e => {
        e.preventDefault()
        if (stock !== null) void run(async () => { await updateProductStockQty(product.id, Number(stock)); setStock(null) })
      }}>
        <button type="button" className={action} disabled={busy || !product.inStock} onClick={() => void run(() => adjustProductStock(product.id, -1))}>-1</button>
        <input aria-label={`Stock for ${product.name}`} className={`${field} w-20`} type="number" min="0" step="1" required disabled={busy}
          value={stock ?? product.stockQty} onChange={e => setStock(e.target.value)} />
        <button className={action} disabled={busy || stock === null}>Update</button>
        <button type="button" className={action} disabled={busy} onClick={() => void run(() => adjustProductStock(product.id, 1))}>+1</button>
      </form>
    </div>
  </article>
}

export function Inventory({ activeStoreId }: { activeStoreId: string }) {
  const { stores, products, loading, isSeeded, readError, seedCatalogFromMock, addProduct } = useCatalog()
  const { busy, run } = useAction()
  const [adding, setAdding] = useState(false)
  const admin = activeStoreId === 'admin'
  const visible = admin ? products : products.filter(p => p.storeId === activeStoreId)
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const text = (key: string) => String(form.get(key) ?? '').trim()
    void run(async () => {
      await addProduct({ storeId: admin ? text('store') : activeStoreId, name: text('name'), price: Number(text('price')), unit: text('unit'), category: text('category'), stockQty: Number(text('stockQty')) })
      setAdding(false)
    })
  }
  return <section className="space-y-3">
    <h1 className="text-xl font-bold">Inventory</h1>
    {loading && <p role="status">Loading catalog…</p>}
    {readError && <p role="alert">{readError}</p>}
    {!isSeeded && <div className="space-y-2 rounded-xl bg-amber-50 p-3">
      <p className="text-sm">Showing demo inventory. A signed-in pilot admin can sync it to enable editing.</p>
      <button className={action} disabled={!admin || loading || busy || !!readError} onClick={() => void run(seedCatalogFromMock, false)}>Sync Initial Catalog to Database</button>
    </div>}
    <fieldset disabled={!isSeeded || !!readError} className="space-y-3 disabled:opacity-60">
      <button className={action} aria-expanded={adding} disabled={busy} onClick={() => setAdding(!adding)}>{adding ? 'Cancel' : '+ Add Item'}</button>
      {adding && <form onSubmit={submit} className="grid grid-cols-2 gap-2 rounded-xl bg-white p-3">
        {admin && <select className={`${field} col-span-2`} name="store" aria-label="Store" required defaultValue="">
          <option disabled value="">Select store</option>{stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>}
        <input className={field} name="name" aria-label="Item name" placeholder="Item name" required pattern=".*\S.*" />
        <input className={field} name="price" aria-label="Price in rupees" placeholder="Price in ₹" type="number" min="0" step="0.01" required />
        <input className={field} name="unit" aria-label="Unit" placeholder="Unit (e.g. 500 ml)" required pattern=".*\S.*" />
        <input className={field} name="category" aria-label="Category" placeholder="Category" required pattern=".*\S.*" />
        <label>Initial Stock <input className={`${field} w-20`} name="stockQty" type="number" min="0" step="1" required defaultValue={20} /></label>
        <button className={`${action} col-span-2`} disabled={busy}>Add Item</button>
      </form>}
      {visible.map(p => <InventoryCard key={p.id} product={p} storeName={admin ? stores.find(s => s.id === p.storeId)?.name : undefined} />)}
      {!visible.length && <p>No items yet.</p>}
    </fieldset>
  </section>
}