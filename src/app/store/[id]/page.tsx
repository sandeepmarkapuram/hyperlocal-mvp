"use client"

import { useParams } from "next/navigation"
import { useState, Suspense, useEffect } from "react"
import { useSetActiveStore } from "@/context/cart-context"
import { BUSY_MESSAGE, useStoreStatus } from "@/context/store-status-context"
import { useCatalog } from "@/context/catalog-context"
import { NavBar } from "@/components/nav-bar"
import { ProductCard } from "@/components/product-card"
import { StickyCart } from "@/components/sticky-cart"
import { CheckoutDrawer } from "@/components/checkout-drawer"

function StoreContent() {
  const routeId = useParams().id as string
  const setStore = useSetActiveStore()
  useEffect(() => {
    if (routeId) setStore(routeId)
  }, [routeId, setStore])
  const { stores, products, loading } = useCatalog()
  const store = stores.find(s => s.id === routeId)
  const [category, setCategory] = useState("all")
  const [showCheckout, setShowCheckout] = useState(false)
  const { ready, isStoreActive } = useStoreStatus()
  if (!store) return <div className="p-8">{loading ? 'Loading store...' : 'Store not found'}</div>
  const active = isStoreActive(store.id)
  const canOrder = ready && active

  // Filter items by storeId
  const storeItems = products.filter((i) => i.storeId === routeId)

  // Further filter by category if not "all"
  const filteredItems = category === "all"
    ? storeItems
    : storeItems.filter((i) => i.category === category)

  const handleCategoryChange = (cat: string) => {
    setCategory(cat)
  }

  const handleOpenCheckout = () => {
    setShowCheckout(true)
  }

  return (
    <div className="max-w-[480px] mx-auto p-4">
      <NavBar />
      {!canOrder && <p role="status" className="mb-3 rounded-xl bg-amber-100 p-3 text-sm font-semibold text-amber-900">{active ? 'Store availability not yet confirmed' : BUSY_MESSAGE}</p>}
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900 mb-1">
          {store.name}
        </h1>
        <p className="text-sm text-slate-500">
          {store.distance} away · ⏱ {store.deliveryTime}
        </p>
      </header>

      <div className="mb-4">
        <div className="flex gap-2 overflow-auto scrollbar-hide">
          <button
            onClick={() => setCategory("all")}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-medium transition"
          >
            All
          </button>
          {Array.from(new Set(storeItems.map(item => item.category))).map((cat) => {
            return (
              <button
                key={cat}
                onClick={() => handleCategoryChange(cat)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-medium transition"
              >
                {cat}
              </button>
            )
          })}
        </div>
      </div>

      <fieldset disabled={!canOrder} aria-label="Products" className="disabled:opacity-60 grid grid-cols-2 gap-2.5 px-3 pb-32">
        {filteredItems.length === 0 ? (
          <div className="col-span-2 text-center py-8 text-slate-500">
            No items in this category
          </div>
        ) : (
          filteredItems.map((item) => (
            <div className="min-w-0" key={item.id}>
              <ProductCard item={item} />
            </div>
          ))
        )}
      </fieldset>

      {canOrder && <StickyCart onOpenCheckout={handleOpenCheckout} />}
      <CheckoutDrawer onClose={() => setShowCheckout(false)} isOpen={showCheckout && canOrder} />
    </div>
  )
}

export default function StorePage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500">Loading store...</div>}>
      <StoreContent />
    </Suspense>
  )
}
