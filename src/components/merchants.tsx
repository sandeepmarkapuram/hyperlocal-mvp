import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useCatalog } from '@/context/catalog-context'
import { supabase } from '@/lib/supabase'
import type { Store } from '@/data/mockData'

const categories = ['Kirana & Essentials', 'Bakery & Sweets', 'Fruits & Vegetables', 'Pharmacy', 'Cafe & Snacks']
const field = 'block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm'
const action = 'rounded-lg bg-green-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50'
type Credentials = { id: string; name: string; pin: string }
type Details = { id: string; owner_name: string | null; phone: string | null; upi_id: string | null; pin: string | null }

function OnboardForm() {
  const { onboardStore } = useCatalog()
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
      setResult({ name, ...credentials }); form.reset(); setPin('')
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not onboard store.') }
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

function DirectoryRow({ store, toggle }: { store: Store; toggle: ReactNode }) {
  const { updateStorePin } = useCatalog()
  const [show, setShow] = useState(false)
  const [next, setNext] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function reset(event: FormEvent) {
    event.preventDefault(); setBusy(true); setMessage('')
    try { await updateStorePin(store.id, next); setNext(''); setShow(false); setMessage('PIN updated.') }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not reset PIN.') }
    finally { setBusy(false) }
  }
  return <article className="space-y-2 border-t py-3 text-sm">
    <strong>{store.name}</strong> · {store.category}
    <p>Owner: {store.ownerName || '—'} · Phone: {store.phone || '—'}</p>{toggle}
    <p>PIN: {store.pin ? show ? store.pin : '••••' : 'Not assigned'} {store.pin && <button className="underline" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>}</p>
    <form onSubmit={reset} className="flex gap-2"><input aria-label={`New PIN for ${store.name}`} placeholder="New 4-digit PIN" className={field} value={next} onChange={e => setNext(e.target.value)} type="password" inputMode="numeric" maxLength={4} pattern="[0-9]{4}" required />
      <button className={action} disabled={busy}>Reset PIN</button></form><p role="status">{message}</p>
  </article>
}

export function Merchants({ availability }: { availability: (store: Store) => ReactNode }) {
  const { stores } = useCatalog()
  const [details, setDetails] = useState<Details[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    async function load() {
      const { data, error } = await supabase.rpc('merchant_directory').returns<Details[]>()
      if (!current) return
      setDetails(Array.isArray(data) ? data : []); setError(error ? 'Directory unavailable. Sign in with a Pilot Admin account and check your connection.' : '')
    }
    void load()
    return () => { current = false }
  }, [stores])
  return <div className="space-y-4"><OnboardForm /><section className="rounded-2xl bg-white p-4 shadow-sm">
    <h2 className="mb-2 font-bold">Onboarded Merchants Directory</h2>
    {error ? <p role="alert">{error}</p> : stores.map(store => {
      const row = details.find(s => s.id === store.id)
      if (!row) return null
      return <DirectoryRow key={store.id} store={{ ...store, ownerName: row.owner_name ?? undefined, phone: row.phone ?? undefined,
        upiId: row.upi_id ?? undefined, pin: store.pin ?? row.pin ?? undefined }} toggle={availability(store)} />
    })}
  </section></div>
}