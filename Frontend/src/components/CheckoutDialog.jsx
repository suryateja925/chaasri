import { useEffect, useRef, useState } from 'react'
import { LockKeyhole, X } from 'lucide-react'
import { supabase } from '../services/supabase'

const emptyAddress = (profile, user) => ({
  full_name: profile?.full_name ?? user?.user_metadata?.full_name ?? '',
  phone: profile?.phone ?? user?.phone ?? '',
  line1: '',
  line2: '',
  city: '',
  state: '',
  postal_code: '',
  country: 'India',
})

const formatPrice = (value) => `₹${Number(value).toLocaleString('en-IN')}`

export default function CheckoutDialog({
  open,
  user,
  profile,
  lines,
  subtotal,
  shipping,
  codEnabled,
  onClose,
  onNeedSignIn,
  onOrderPlaced,
}) {
  const [addresses, setAddresses] = useState([])
  const [selectedAddressId, setSelectedAddressId] = useState('')
  const [address, setAddress] = useState(() => emptyAddress(profile, user))
  const [contactEmail, setContactEmail] = useState(user?.email ?? '')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const addressTouched = useRef(false)

  useEffect(() => {
    if (!open || !user?.id) return undefined

    let active = true
    supabase
      .from('addresses')
      .select('id,label,full_name,phone,line1,line2,city,state,postal_code,country,is_default')
      .eq('user_id', user.id)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: false })
      .then(({ data, error: loadError }) => {
        if (!active) return
        if (loadError) {
          setError(loadError.message)
          setAddresses([])
        } else {
          const savedAddresses = data ?? []
          setAddresses(savedAddresses)
          const preferred = savedAddresses.find((item) => item.is_default) ?? savedAddresses[0]
          if (preferred && !addressTouched.current) {
            setSelectedAddressId(preferred.id)
            setAddress({ ...preferred, country: 'India' })
          } else if (!addressTouched.current) {
            setSelectedAddressId('')
            setAddress(emptyAddress(profile, user))
          }
        }
      })
      .catch((loadError) => {
        if (!active) return
        setError(loadError instanceof Error ? loadError.message : 'Unable to load saved addresses.')
      })

    return () => {
      active = false
    }
  }, [open, user, profile])

  if (!open) return null

  function updateAddress(field, value) {
    addressTouched.current = true
    setAddress((current) => ({ ...current, [field]: value }))
  }

  function selectAddress(addressId) {
    addressTouched.current = true
    setSelectedAddressId(addressId)
    const saved = addresses.find((item) => item.id === addressId)
    setAddress(saved ? { ...saved, country: 'India' } : emptyAddress(profile, user))
  }

  async function placeOrder(event) {
    event.preventDefault()
    if (!user?.id) {
      setError('Sign in to place your order.')
      return
    }

    setBusy(true)
    setError('')
    try {
      const { data, error: orderError } = await supabase.rpc('place_order', {
        p_items: lines.map(({ product, quantity, customization }) => ({
          product_id: product.id,
          quantity,
          customization: customization || null,
        })),
        p_shipping_address: {
          full_name: address.full_name.trim(),
          phone: address.phone.trim(),
          line1: address.line1.trim(),
          line2: address.line2?.trim() || null,
          city: address.city.trim(),
          state: address.state.trim(),
          postal_code: address.postal_code.trim(),
          country: 'India',
        },
        p_payment_method: 'cod',
        p_contact_email: contactEmail.trim() || null,
        p_contact_phone: address.phone.trim(),
        p_coupon_code: null,
        p_notes: notes.trim() || null,
      })
      if (orderError) throw orderError
      if (!data?.id || !data?.order_number) throw new Error('The order could not be confirmed. Please check your orders before trying again.')
      onOrderPlaced(data)
    } catch (orderError) {
      setError(orderError instanceof Error ? orderError.message : orderError?.message ?? 'Unable to place your order.')
    } finally {
      setBusy(false)
    }
  }

  const inputClass = 'mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none focus:border-accent'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-dark/50 p-3 sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose()
      }}
    >
      <section role="dialog" aria-modal="true" aria-labelledby="checkout-title" className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-line bg-cream shadow-2xl">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-cream px-5 py-4 sm:px-7">
          <div>
            <p className="text-[10px] font-semibold tracking-[0.2em] text-accent uppercase">Secure checkout</p>
            <h2 id="checkout-title" className="mt-1 font-display text-2xl text-dark">Delivery & payment</h2>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close checkout" className="rounded-full p-2 text-muted hover:bg-white disabled:opacity-50">
            <X size={18} />
          </button>
        </header>

        {!user?.id ? (
          <div className="p-6 sm:p-8">
            <p className="text-sm leading-relaxed text-muted">Sign in to use your saved delivery details and securely place your order.</p>
            <button
              type="button"
              onClick={onNeedSignIn}
              className="mt-5 rounded-full bg-accent px-5 py-3 text-sm font-semibold text-white"
            >
              Sign in to continue
            </button>
          </div>
        ) : (
          <form onSubmit={placeOrder} className="grid gap-7 p-5 sm:p-7 lg:grid-cols-[1fr_0.75fr]">
            <div className="space-y-5">
              {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs leading-relaxed text-rose-700">{error}</p>}

              {addresses.length > 0 && (
                <label className="block text-xs font-semibold text-dark">
                  Saved delivery address
                  <select
                    value={selectedAddressId}
                    onChange={(event) => selectAddress(event.target.value)}
                    className={inputClass}
                  >
                    <option value="">Enter a different address</option>
                    {addresses.map((saved) => (
                      <option key={saved.id} value={saved.id}>
                        {saved.label || saved.full_name} — {saved.city}, {saved.postal_code}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div>
                <h3 className="font-display text-lg text-dark">Delivery address</h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-medium text-dark">
                    Recipient name
                    <input required autoComplete="name" value={address.full_name} onChange={(event) => updateAddress('full_name', event.target.value)} className={inputClass} />
                  </label>
                  <label className="text-xs font-medium text-dark">
                    Mobile number
                    <input required type="tel" autoComplete="tel" value={address.phone} onChange={(event) => updateAddress('phone', event.target.value)} className={inputClass} />
                  </label>
                  <label className="text-xs font-medium text-dark sm:col-span-2">
                    Address
                    <input required autoComplete="address-line1" value={address.line1} onChange={(event) => updateAddress('line1', event.target.value)} className={inputClass} />
                  </label>
                  <label className="text-xs font-medium text-dark sm:col-span-2">
                    Apartment, landmark (optional)
                    <input autoComplete="address-line2" value={address.line2 ?? ''} onChange={(event) => updateAddress('line2', event.target.value)} className={inputClass} />
                  </label>
                  <label className="text-xs font-medium text-dark">
                    City
                    <input required autoComplete="address-level2" value={address.city} onChange={(event) => updateAddress('city', event.target.value)} className={inputClass} />
                  </label>
                  <label className="text-xs font-medium text-dark">
                    State
                    <input required autoComplete="address-level1" value={address.state} onChange={(event) => updateAddress('state', event.target.value)} className={inputClass} />
                  </label>
                  <label className="text-xs font-medium text-dark">
                    PIN code
                    <input required autoComplete="postal-code" inputMode="numeric" pattern="[0-9]{6}" value={address.postal_code} onChange={(event) => updateAddress('postal_code', event.target.value)} className={inputClass} />
                  </label>
                  <label className="text-xs font-medium text-dark">
                    Delivery country
                    <input value="India" readOnly className={`${inputClass} bg-cream text-muted`} />
                  </label>
                  <label className="text-xs font-medium text-dark sm:col-span-2">
                    Email for order updates (optional)
                    <input type="email" autoComplete="email" value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} className={inputClass} />
                  </label>
                  <label className="text-xs font-medium text-dark sm:col-span-2">
                    Order note (optional)
                    <textarea rows="2" maxLength="300" value={notes} onChange={(event) => setNotes(event.target.value)} className={inputClass} />
                  </label>
                </div>
              </div>

              <div className="rounded-2xl border border-line bg-white p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-dark">
                  <LockKeyhole size={15} className="text-accent" /> Cash on delivery
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  {codEnabled
                    ? 'Pay in Indian rupees when your order arrives. No online payment is taken in this checkout.'
                    : 'Cash on delivery is temporarily unavailable. Your order cannot be placed right now.'}
                </p>
              </div>
            </div>

            <aside className="h-fit rounded-2xl border border-line bg-white p-4 sm:p-5">
              <h3 className="font-display text-lg text-dark">Order summary</h3>
              <div className="mt-4 max-h-52 space-y-3 overflow-y-auto">
                {lines.map(({ key, product, quantity, customization }) => (
                  <div key={key} className="flex justify-between gap-3 text-xs">
                    <span className="text-muted">
                      {product.name} × {quantity}
                      {customization && <span className="block text-[10px]">Personalisation: {customization}</span>}
                    </span>
                    <span className="shrink-0 font-medium text-dark">{formatPrice(Number(product.price) * quantity)}</span>
                  </div>
                ))}
              </div>
              <div className="mt-4 space-y-2 border-t border-line pt-4 text-xs">
                <div className="flex justify-between text-muted"><span>Subtotal</span><span>{formatPrice(subtotal)}</span></div>
                <div className="flex justify-between text-muted"><span>Delivery</span><span>{shipping === 0 ? 'Free' : formatPrice(shipping)}</span></div>
                <div className="flex justify-between border-t border-line pt-3 text-sm font-semibold text-dark"><span>Total</span><span>{formatPrice(subtotal + shipping)}</span></div>
              </div>
              <button
                type="submit"
                disabled={busy || lines.length === 0 || !codEnabled}
                className="mt-5 w-full rounded-full bg-accent px-4 py-3 text-sm font-semibold text-white transition hover:bg-accent/90 disabled:opacity-60"
              >
                {busy ? 'Placing order…' : `Place order · ${formatPrice(subtotal + shipping)}`}
              </button>
              <p className="mt-3 text-center text-[10px] leading-relaxed text-muted">Inventory and final totals are checked securely when you place the order.</p>
            </aside>
          </form>
        )}
      </section>
    </div>
  )
}
