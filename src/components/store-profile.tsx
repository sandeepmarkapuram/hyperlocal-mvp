import { useEffect, useState, type FormEvent } from 'react'
import { useCatalog, type StoreProfile } from '@/context/catalog-context'
import { supabase } from '@/lib/supabase'

type PinAccess = { activeStoreId: string; pin: string }

function ProfileForm({ storeId, activeStoreId, pin }: PinAccess & { storeId: string }) {
  const { updateStoreProfile } = useCatalog()
  const [profile, setProfile] = useState<StoreProfile | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    async function load() {
      const { data, error } = await supabase.rpc('get_store_profile_with_pin', { p_store_id: storeId, p_active_store_id: activeStoreId, p_pin: pin })
        .select('name,ownerName:owner_name,phone,upiId:upi_id,deliveryTime:delivery_time,minOrder:min_order').single<StoreProfile>()
      if (!current) return
      if (error || !data) setError('Could not load this store profile. Check your connection and unlock the store again.')
      else setProfile({ ...data, ownerName: data.ownerName ?? '', phone: data.phone ?? '', upiId: data.upiId ?? '' })
    }
    void load()
    return () => { current = false }
  }, [storeId, activeStoreId, pin])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const text = (key: keyof StoreProfile) => String(form.get(key) ?? '').trim()
    setSaving(true); setSaved(false); setError('')
    try {
      await updateStoreProfile(storeId, { name: text('name'), ownerName: text('ownerName'), phone: text('phone'),
        upiId: text('upiId'), deliveryTime: text('deliveryTime'), minOrder: Number(text('minOrder')) }, activeStoreId, pin)
      setSaved(true)
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save profile.') }
    finally { setSaving(false) }
  }

  if (!profile) return error ? <p role="alert">{error}</p> : <p role="status">Loading store profile...</p>
  return <form onSubmit={save} onChange={() => setSaved(false)} className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100 space-y-3">
    <h2 className="font-bold">Store Profile</h2>
    <fieldset disabled={saving} className="space-y-3">
      {([['name', 'Store Name'], ['ownerName', 'Owner Name'], ['phone', 'Mobile Number'], ['upiId', 'UPI ID'],
        ['deliveryTime', 'Estimated Delivery Time'], ['minOrder', 'Minimum Order (₹)']] as const).map(([key, label]) =>
        <label key={key} className="block text-sm font-medium">{label}
          <input name={key} defaultValue={profile[key]} required={key !== 'upiId'} type={key === 'minOrder' ? 'number' : key === 'phone' ? 'tel' : 'text'}
            min={key === 'minOrder' ? 0 : undefined} step={key === 'minOrder' ? '0.01' : undefined}
            placeholder={key === 'upiId' ? 'store@upi' : key === 'deliveryTime' ? '15-20 mins' : undefined}
            className="block w-full rounded-lg border border-slate-300 px-3 py-2" />
        </label>)}
      <button className="bg-[#0C831F] text-white font-semibold w-full py-2.5 rounded-xl">{saving ? 'Saving…' : 'Save Profile'}</button>
    </fieldset>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {saved && <p role="status" className="rounded-xl bg-green-50 p-3 text-green-800">Profile updated!</p>}
  </form>
}

export function MerchantProfile({ activeStoreId, pin }: PinAccess) {
  const { stores, loading } = useCatalog()
  const [profileStoreId, setProfileStoreId] = useState(() => stores[0]?.id ?? '')
  const admin = activeStoreId === 'admin'
  const store = admin ? stores.find(s => s.id === profileStoreId) ?? stores[0] : stores.find(s => s.id === activeStoreId)
  if (loading) return <p role="status">Loading store profile...</p>
  return <section className="space-y-3">
    {admin && <label className="block text-sm font-medium">Store to edit
      <select value={store?.id ?? ''} onChange={e => setProfileStoreId(e.target.value)} className="block w-full rounded-xl border bg-white p-2">
        {stores.map(store => <option key={store.id} value={store.id}>{store.name}</option>)}
      </select></label>}
    {store ? <ProfileForm key={store.id} storeId={store.id} activeStoreId={activeStoreId} pin={pin} /> : <p>No store profile available.</p>}
  </section>
}