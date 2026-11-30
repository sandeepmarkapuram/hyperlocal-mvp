import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useCatalog } from '@/context/catalog-context'
import { supabase } from '@/lib/supabase'
import type { Store } from '@/data/mockData'
import { useMerchantNotification } from './merchant-notifications'

const categories = ['Kirana & Essentials', 'Bakery & Sweets', 'Fruits & Vegetables', 'Pharmacy', 'Cafe & Snacks']
const field = 'block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm'
const action = 'rounded-lg bg-green-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50'
type Credentials = { id: string; name: string; pin: string }
type DirectoryEntry = Omit<Store, 'deliveryTime' | 'ownerName' | 'phone' | 'upiId' | 'pin'> & {
  delivery_time: string; owner_name: string | null; phone: string | null; upi_id: string | null; pin: string | null
}

function OnboardForm({ onChanged }: { onChanged: () => void }) {
  const { onboardStore } = useCatalog()
  const notify = useMerchantNotification()
  const [pin, setPin] = useState('')
  const [result, setResult] = useState<Credentials | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const text = (key: string) => String(data.get(key) ?? '').trim()
    setBusy(true); setError(''); setResult(null); setCopied(false)
    try {
      const name = text('name')
      if (!name || !text('ownerName') || !text('phone') || !text('deliveryTime')) throw new Error('Complete all required fields.')
      const credentials = await onboardStore({ name, category: text('category'), ownerName: text('ownerName'), phone: text('phone'),
        upiId: text('upiId'), deliveryTime: text('deliveryTime'), distance: text('distance'), minOrder: Number(text('minOrder')), pin })
      onChanged()
      setResult({ name, ...credentials }); form.reset(); setPin('')
      notify({ type: 'success', message: `Saved: ${name} onboarded successfully.` })
    } catch (e) { notify({ type: 'error', message: e instanceof Error ? e.message : 'Could not onboard store.' }) }
    finally { setBusy(false) }
  }
  async function copy() {
    if (!result) return
    try {
      await navigator.clipboard.writeText(`Welcome to RR Nagar Local! Your store "${result.name}" is live. Open ${location.origin}/merchant, select your store, and log in with PIN: ${result.pin}.`)
      setCopied(true); setError('')
    } catch { setError('Clipboard unavailable. Copy the credentials manually.') }
  }
  return <section className="rounded-2xl bg-white p-4 shadow-sm">
    <h2 className="font-bold">Onboard New Merchant</h2>
    <form onSubmit={submit}><fieldset disabled={busy} className="mt-3 grid gap-3 text-sm">
      <label>Store Name<input className={field} name="name" required /></label>
      <label>Category<select className={field} name="category">{categories.map(c => <option key={c}>{c}</option>)}</select></label>
      <label>Owner Name<input className={field} name="ownerName" required /></label>
      <label>Mobile Number<input className={field} name="phone" type="tel" required /></label>
      <label>UPI ID (optional)<input className={field} name="upiId" /></label>
      <label>Delivery Time<input className={field} name="deliveryTime" defaultValue="15-20 mins" required /></label>
      <label>Distance (optional)<input className={field} name="distance" placeholder="e.g. 1.2 km" /></label>
      <label>Min Order ₹<input className={field} name="minOrder" type="number" min="0" step="0.01" defaultValue="99" required /></label>
      <label>4-Digit PIN<input className={field} value={pin} inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required onChange={e => setPin(e.target.value)} /></label>
      <button type="button" onClick={() => setPin(String(1000 + crypto.getRandomValues(new Uint32Array(1))[0] % 8999))}>Generate</button>
      <button className={action}>Onboard Store &amp; Generate Credentials</button>
    </fieldset></form>
    {result && <div role="status" className="mt-3 rounded-xl bg-green-50 p-3 text-green-900">
      <strong>{result.name} is live</strong><p>Store ID: {result.id}</p><p>Assigned 4-Digit PIN: {result.pin}</p>
      <button className="underline" onClick={copy}>{copied ? 'Copied' : 'Copy Onboarding Message'}</button>
    </div>}
    {error && <p role="alert" className="text-red-700">{error}</p>}
  </section>
}

function DirectoryRow({ store, toggle, unlockedPin, onChanged }: { store: Store; toggle: ReactNode; unlockedPin: string; onChanged: () => void }) {
  const { updateStorePin, removeStore } = useCatalog()
  const notify = useMerchantNotification()
  const [show, setShow] = useState(false)
  const [next, setNext] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [erasing, setErasing] = useState(false)
  async function reset(event: FormEvent) {
    event.preventDefault(); setBusy(true)
    try {
      await updateStorePin(store.id, next); setNext(''); setShow(false)
      onChanged()
      notify({ type: 'success', message: `Saved: PIN updated for ${store.name}.` })
    }
    catch (e) { notify({ type: 'error', message: e instanceof Error ? e.message : 'Could not reset PIN.' }) }
    finally { setBusy(false) }
  }
  async function erase() {
    if (erasing) return
    setErasing(true)
    try {
      await removeStore('admin', unlockedPin, store.id)
      onChanged()
      setConfirming(false)
      notify({ type: 'erased', message: `Erased: ${store.name} has been removed.` })
    } catch (e) {
      notify({ type: 'error', message: e instanceof Error ? e.message : 'Could not remove merchant.' })
    } finally { setErasing(false) }
  }
  return <article className="space-y-2 border-t py-3 text-sm">
    <strong>{store.name}</strong> · {store.category}
    <p>Owner: {store.ownerName || '—'} · Phone: {store.phone || '—'}</p>{toggle}
    <p>PIN: {store.pin ? show ? store.pin : '••••' : 'Not assigned'} {store.pin && <button className="underline" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>}</p>
    <form onSubmit={reset} className="flex gap-2"><input aria-label={`New PIN for ${store.name}`} placeholder="New 4-digit PIN" className={field} value={next} onChange={e => setNext(e.target.value)} type="password" inputMode="numeric" maxLength={4} pattern="[0-9]{4}" required />
      <button className={action} disabled={busy || erasing}>Reset PIN</button></form>
    {confirming ? <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
      <span className="text-rose-700">Erase permanently?</span>
      <button type="button" disabled={busy || erasing} onClick={erase} className="rounded-lg bg-rose-600 px-2.5 py-1 text-white disabled:opacity-50">{erasing ? 'Erasing…' : 'Confirm Erase'}</button>
      <button type="button" disabled={erasing} onClick={() => setConfirming(false)} className="rounded-lg border border-slate-200 px-2.5 py-1 disabled:opacity-50">Cancel</button>
    </div> : <button type="button" disabled={busy} onClick={() => setConfirming(true)}
      aria-label={`Remove ${store.name}`} className="text-rose-600 border border-rose-200 hover:bg-rose-50 px-2.5 py-1 rounded-lg text-xs font-semibold disabled:opacity-50">Remove</button>}
  </article>
}

function MerchantDirectory({ activeStoreId, unlockedPin, availability, revision, onChanged }: {
  activeStoreId: string; unlockedPin: string; availability: (store: Store) => ReactNode; revision: number; onChanged: () => void
}) {
  const { stores } = useCatalog()
  const [directory, setDirectory] = useState<DirectoryEntry[] | 'unavailable' | null>(null)
  useEffect(() => {
    let current = true
    async function load() {
      try {
        const { data, error } = await supabase.rpc('get_merchants_directory_with_pin', {
          p_active_store_id: activeStoreId, p_pin: unlockedPin,
        }).returns<DirectoryEntry[]>()
        if (current) setDirectory(!error && Array.isArray(data) ? data : 'unavailable')
      } catch {
        if (current) setDirectory('unavailable')
      }
    }
    void load()
    return () => { current = false }
  }, [activeStoreId, unlockedPin, revision])

  if (directory === null) return <p role="status">Loading merchant directory…</p>
  if (directory === 'unavailable') return <>
    <p role="status" className="text-sm text-slate-600">Showing public catalog listings only. To load private details, check your connection and unlock Pilot Admin again.</p>
    {stores.length > 0 ? <ul>{stores.map(store => <li key={store.id} className="border-t py-3 text-sm">
      <strong>{store.name}</strong> · {store.category}
    </li>)}</ul> : <p>No catalog listings available.</p>}
  </>
  if (directory.length === 0) return <p>No onboarded merchants found.</p>
  return directory.map(({ delivery_time, owner_name, phone, upi_id, pin, ...row }) => {
    const store: Store = { ...row, deliveryTime: delivery_time, ownerName: owner_name ?? undefined,
      phone: phone ?? undefined, upiId: upi_id ?? undefined, pin: pin ?? undefined }
    return <DirectoryRow key={store.id} store={store} toggle={availability(store)} unlockedPin={unlockedPin} onChanged={onChanged} />
  })
}

export function Merchants({ activeStoreId, availability, unlockedPin }: {
  activeStoreId: string; availability: (store: Store) => ReactNode; unlockedPin: string | null
}) {
  const [revision, setRevision] = useState(0)
  const onChanged = () => setRevision(value => value + 1)
  return <div className="space-y-4"><OnboardForm onChanged={onChanged} /><section className="rounded-2xl bg-white p-4 shadow-sm">
    <h2 className="mb-2 font-bold">Onboarded Merchants Directory</h2>
    {activeStoreId === 'admin' && unlockedPin ?
      <MerchantDirectory activeStoreId={activeStoreId} unlockedPin={unlockedPin} availability={availability} revision={revision} onChanged={onChanged} /> :
      <p className="text-sm text-slate-600">Use Switch Store to unlock Pilot Admin with your PIN and view the directory.</p>}
  </section></div>
}