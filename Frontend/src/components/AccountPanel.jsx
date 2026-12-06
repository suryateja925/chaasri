import { useCallback, useEffect, useRef, useState } from 'react'
import { RecaptchaVerifier, signInWithPhoneNumber } from '@firebase/auth'
import { LogOut, MapPin, Pencil, Plus, Save, Trash2, X } from 'lucide-react'
import { useAuth } from '../context/useAuth'
import { firebaseAuth } from '../services/firebase'
import { supabase } from '../services/supabase'
import OrderHistory from './OrderHistory'

function ProfileEditor({ user, profile, onClose }) {
  const { profileError, refreshProfile, signOut } = useAuth()
  const [form, setForm] = useState({
    fullName: profile?.full_name ?? user.user_metadata?.full_name ?? '',
    phone: profile?.phone ?? user.user_metadata?.phone ?? '',
    avatarUrl: profile?.avatar_url ?? '',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const updateField = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }))
  }

  async function saveProfile(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')

    try {
      const { error: saveError } = await supabase.from('profiles').upsert(
        {
          id: user.id,
          email: user.email,
          full_name: form.fullName.trim(),
          phone: form.phone.trim() || null,
          avatar_url: form.avatarUrl.trim() || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' },
      )

      if (saveError) {
        setError(saveError.message)
      } else {
        await refreshProfile()
        setNotice('Your profile has been saved.')
      }
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save your profile.')
    } finally {
      setBusy(false)
    }
  }

  async function handleSignOut() {
    setBusy(true)
    setError('')
    try {
      const { error: signOutError } = await signOut()
      if (signOutError) {
        setError(signOutError.message)
      } else {
        onClose()
      }
    } catch (signOutError) {
      setError(signOutError instanceof Error ? signOutError.message : 'Unable to sign out.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold tracking-[0.2em] text-accent uppercase">Your account</p>
          <h2 className="mt-2 font-display text-2xl text-dark">Profile details</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Close account panel" className="rounded-full p-2 text-muted hover:bg-cream">
          <X size={18} />
        </button>
      </div>

      <form className="mt-6 space-y-4" onSubmit={saveProfile}>
        {profileError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{profileError}</p>}
        <label className="block text-xs font-medium text-dark">
          Full name
          <input
            required
            autoComplete="name"
            value={form.fullName}
            onChange={updateField('fullName')}
            className="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none focus:border-accent"
          />
        </label>
        <label className="block text-xs font-medium text-dark">
          Email
          <input
            type="email"
            value={user.email ?? ''}
            readOnly
            className="mt-1.5 w-full rounded-xl border border-line bg-cream px-3 py-2.5 text-sm text-muted"
          />
        </label>
        <label className="block text-xs font-medium text-dark">
          Phone
          <input
            type="tel"
            autoComplete="tel"
            value={form.phone}
            onChange={updateField('phone')}
            className="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none focus:border-accent"
          />
        </label>
        <label className="block text-xs font-medium text-dark">
          Avatar image URL
          <input
            type="url"
            value={form.avatarUrl}
            onChange={updateField('avatarUrl')}
            placeholder="https://example.com/photo.jpg"
            className="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none focus:border-accent"
          />
        </label>

        {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{error}</p>}
        {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-700">{notice}</p>}

        <div className="flex flex-wrap gap-3 pt-1">
          <button
            type="submit"
            disabled={busy || !user.id}
            className="inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2.5 text-xs font-semibold text-white hover:bg-accent/90 disabled:opacity-60"
          >
            <Save size={14} /> {busy ? 'Saving…' : 'Save profile'}
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-full border border-line px-4 py-2.5 text-xs font-semibold text-dark hover:bg-cream disabled:opacity-60"
          >
            <LogOut size={14} /> Sign out
          </button>
        </div>
      </form>

      {user.id && (
        <>
          <OrderHistory userId={user.id} />
          <AddressBook user={user} profile={profile} />
        </>
      )}
    </>
  )
}

function AddressBook({ user, profile }) {
  const [addresses, setAddresses] = useState([])
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [form, setForm] = useState(() => ({
    label: 'Home',
    full_name: profile?.full_name ?? user.user_metadata?.full_name ?? '',
    phone: profile?.phone ?? user.user_metadata?.phone ?? '',
    line1: '',
    line2: '',
    city: '',
    state: '',
    postal_code: '',
    country: 'India',
  }))

  const loadAddresses = useCallback(async () => {
    return supabase
      .from('addresses')
      .select('id,label,full_name,phone,line1,line2,city,state,postal_code,country,is_default')
      .eq('user_id', user.id)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: false })
  }, [user.id])

  useEffect(() => {
    let active = true
    loadAddresses()
      .then(({ data, error: loadError }) => {
        if (!active) return
        if (loadError) setError(loadError.message)
        else setAddresses(data ?? [])
        setLoading(false)
      })
      .catch((loadError) => {
        if (!active) return
        setError(loadError instanceof Error ? loadError.message : 'Unable to load saved addresses.')
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [loadAddresses])

  async function refreshAddresses() {
    const { data, error: loadError } = await loadAddresses()
    if (loadError) setError(loadError.message)
    else setAddresses(data ?? [])
  }

  const updateField = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }))
  }

  function startNewAddress() {
    setEditingId(null)
    setForm({
      label: 'Home',
      full_name: profile?.full_name ?? user.user_metadata?.full_name ?? '',
      phone: profile?.phone ?? user.user_metadata?.phone ?? '',
      line1: '',
      line2: '',
      city: '',
      state: '',
      postal_code: '',
      country: 'India',
    })
    setError('')
    setNotice('')
    setFormOpen(true)
  }

  function editAddress(address) {
    setEditingId(address.id)
    setForm({
      label: address.label ?? '',
      full_name: address.full_name,
      phone: address.phone,
      line1: address.line1,
      line2: address.line2 ?? '',
      city: address.city,
      state: address.state,
      postal_code: address.postal_code,
      country: address.country,
    })
    setError('')
    setNotice('')
    setFormOpen(true)
  }

  async function saveAddress(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    const payload = {
      ...form,
      user_id: user.id,
      label: form.label.trim() || null,
      full_name: form.full_name.trim(),
      phone: form.phone.trim(),
      line1: form.line1.trim(),
      line2: form.line2.trim() || null,
      city: form.city.trim(),
      state: form.state.trim(),
      postal_code: form.postal_code.trim(),
      country: form.country.trim(),
    }

    try {
      const query = editingId
        ? supabase.from('addresses').update(payload).eq('id', editingId)
        : supabase.from('addresses').insert(payload)
      const { error: saveError } = await query

      if (saveError) {
        setError(saveError.message)
      } else {
        setFormOpen(false)
        setNotice(editingId ? 'Address updated.' : 'Address saved.')
        await refreshAddresses()
      }
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save this address.')
    } finally {
      setBusy(false)
    }
  }

  async function deleteAddress(addressId) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { error: deleteError } = await supabase
        .from('addresses')
        .delete()
        .eq('id', addressId)
        .eq('user_id', user.id)

      if (deleteError) {
        setError(deleteError.message)
      } else {
        setNotice('Address removed.')
        await refreshAddresses()
      }
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Unable to remove this address.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-8 border-t border-line pt-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold tracking-[0.2em] text-accent uppercase">Delivery details</p>
          <h3 className="mt-1 font-display text-xl text-dark">Saved addresses</h3>
        </div>
        {!formOpen && (
          <button
            type="button"
            onClick={startNewAddress}
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-2 text-xs font-semibold text-dark hover:bg-lavender/50"
          >
            <Plus size={14} /> Add address
          </button>
        )}
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-700">{notice}</p>}

      {formOpen && (
        <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={saveAddress}>
          <label className="text-xs font-medium text-dark">
            Label
            <input value={form.label} onChange={updateField('label')} placeholder="Home, Work…" className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-medium text-dark">
            Recipient
            <input required value={form.full_name} onChange={updateField('full_name')} autoComplete="name" className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-medium text-dark">
            Phone
            <input required type="tel" value={form.phone} onChange={updateField('phone')} autoComplete="tel" className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-medium text-dark">
            Address line 1
            <input required value={form.line1} onChange={updateField('line1')} autoComplete="address-line1" className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-medium text-dark">
            Address line 2
            <input value={form.line2} onChange={updateField('line2')} autoComplete="address-line2" className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-medium text-dark">
            City
            <input required value={form.city} onChange={updateField('city')} autoComplete="address-level2" className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-medium text-dark">
            State
            <input required value={form.state} onChange={updateField('state')} autoComplete="address-level1" className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-medium text-dark">
            Postal code
            <input required value={form.postal_code} onChange={updateField('postal_code')} autoComplete="postal-code" className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-medium text-dark sm:col-span-2">
            Country
            <input required value={form.country} onChange={updateField('country')} autoComplete="country-name" className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-sm" />
          </label>
          <div className="flex gap-2 sm:col-span-2">
            <button type="submit" disabled={busy} className="rounded-full bg-accent px-4 py-2 text-xs font-semibold text-white disabled:opacity-60">
              {busy ? 'Saving…' : editingId ? 'Update address' : 'Save address'}
            </button>
            <button type="button" onClick={() => setFormOpen(false)} disabled={busy} className="rounded-full border border-line px-4 py-2 text-xs font-semibold text-dark">
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="mt-4 text-xs text-muted">Loading saved addresses…</p>
      ) : addresses.length === 0 ? (
        !formOpen && <p className="mt-4 text-xs text-muted">No saved addresses yet.</p>
      ) : (
        <div className="mt-4 space-y-3">
          {addresses.map((address) => (
            <article key={address.id} className="flex items-start gap-3 rounded-xl border border-line bg-white p-3">
              <MapPin size={16} className="mt-0.5 shrink-0 text-accent" />
              <div className="min-w-0 flex-1 text-xs leading-relaxed text-muted">
                <p className="font-semibold text-dark">
                  {address.label || 'Address'}{address.is_default ? ' · Default' : ''}
                </p>
                <p>{address.full_name} · {address.phone}</p>
                <p>{address.line1}{address.line2 ? `, ${address.line2}` : ''}, {address.city}, {address.state} {address.postal_code}, {address.country}</p>
              </div>
              <button type="button" onClick={() => editAddress(address)} disabled={busy} aria-label={`Edit ${address.label || 'address'}`} className="rounded-full p-1.5 text-muted hover:bg-cream disabled:opacity-60">
                <Pencil size={14} />
              </button>
              <button type="button" onClick={() => deleteAddress(address.id)} disabled={busy} aria-label={`Delete ${address.label || 'address'}`} className="rounded-full p-1.5 text-rose-600 hover:bg-rose-50 disabled:opacity-60">
                <Trash2 size={14} />
              </button>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

function SignInForm({ onClose }) {
  const { signIn, signInWithGoogle, signInWithLegacy, signUp } = useAuth()
  const [mode, setMode] = useState('sign-in')
  const [authProvider, setAuthProvider] = useState('firebase')
  const [phoneMode, setPhoneMode] = useState(false)
  const [verificationCode, setVerificationCode] = useState('')
  const [phoneConfirmation, setPhoneConfirmation] = useState(null)
  const [form, setForm] = useState({ fullName: '', phone: '', email: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const recaptchaVerifier = useRef(null)

  useEffect(() => () => recaptchaVerifier.current?.clear(), [])

  const updateField = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }))
  }

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')

    try {
      const result = mode === 'sign-up'
        ? await signUp({ ...form, email: form.email.trim() })
        : authProvider === 'legacy'
          ? await signInWithLegacy(form.email.trim(), form.password)
          : await signIn(form.email.trim(), form.password)

      if (result.error) {
        setError(result.error.message)
      } else if (mode === 'sign-in') {
        onClose()
      } else {
        setNotice('Your account is ready and signed in.')
      }
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : 'Unable to complete sign-in.')
    } finally {
      setBusy(false)
    }
  }

  function changeMode(nextMode) {
    setMode(nextMode)
    setPhoneMode(false)
    setPhoneConfirmation(null)
    setVerificationCode('')
    setError('')
    setNotice('')
  }

  async function signInGoogle() {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await signInWithGoogle()
      if (result.error) setError(result.error.message)
      else onClose()
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : 'Unable to sign in with Google.')
    } finally {
      setBusy(false)
    }
  }

  async function requestPhoneCode(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (!firebaseAuth) throw new Error('Firebase is not configured for phone sign-in.')
      const digits = form.phone.replace(/[^\d+]/g, '')
      const phoneNumber = digits.startsWith('+') ? digits : `+91${digits.replace(/^0/, '')}`
      if (!/^\+91[6-9]\d{9}$/.test(phoneNumber)) {
        throw new Error('Enter a valid Indian mobile number, with or without the +91 prefix.')
      }

      if (!recaptchaVerifier.current) {
        recaptchaVerifier.current = new RecaptchaVerifier(firebaseAuth, 'firebase-recaptcha', { size: 'invisible' })
      }
      const confirmation = await signInWithPhoneNumber(firebaseAuth, phoneNumber, recaptchaVerifier.current)
      setPhoneConfirmation(confirmation)
      setNotice('Verification code sent. Enter the code from your SMS.')
    } catch (authError) {
      recaptchaVerifier.current?.clear()
      recaptchaVerifier.current = null
      setError(authError instanceof Error ? authError.message : 'Unable to send a verification code.')
    } finally {
      setBusy(false)
    }
  }

  async function confirmPhoneCode(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (!phoneConfirmation) throw new Error('Request a verification code first.')
      await phoneConfirmation.confirm(verificationCode.trim())
      onClose()
    } catch (authError) {
      setError(authError instanceof Error ? authError.message : 'Unable to verify this phone number.')
    } finally {
      setBusy(false)
    }
  }

  function toggleAuthProvider() {
    setAuthProvider((current) => current === 'firebase' ? 'legacy' : 'firebase')
    setMode('sign-in')
    setPhoneMode(false)
    setPhoneConfirmation(null)
    setVerificationCode('')
    setError('')
    setNotice('')
  }

  function togglePhoneMode() {
    setPhoneMode((current) => !current)
    setPhoneConfirmation(null)
    setVerificationCode('')
    setError('')
    setNotice('')
  }

  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold tracking-[0.2em] text-accent uppercase">CHAASRI account</p>
          <h2 className="mt-2 font-display text-2xl text-dark">
            {mode === 'sign-up' ? 'Create your account' : 'Welcome back'}
          </h2>
        </div>
        <button type="button" onClick={onClose} aria-label="Close account panel" className="rounded-full p-2 text-muted hover:bg-cream">
          <X size={18} />
        </button>
      </div>

      <form className="mt-6 space-y-4" onSubmit={submit}>
        {mode === 'sign-up' && authProvider === 'firebase' && (
          <>
            <label className="block text-xs font-medium text-dark">
              Full name
              <input
                required
                autoComplete="name"
                value={form.fullName}
                onChange={updateField('fullName')}
                className="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none focus:border-accent"
              />
            </label>
            <label className="block text-xs font-medium text-dark">
              Phone (optional)
              <input
                type="tel"
                autoComplete="tel"
                value={form.phone}
                onChange={updateField('phone')}
                className="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none focus:border-accent"
              />
            </label>
          </>
        )}
        {!(mode === 'sign-in' && authProvider === 'firebase' && phoneMode) && (
          <>
            <label className="block text-xs font-medium text-dark">
              Email
              <input
                type="email"
                required
                autoComplete="email"
                value={form.email}
                onChange={updateField('email')}
                className="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none focus:border-accent"
              />
            </label>
            <label className="block text-xs font-medium text-dark">
              Password
              <input
                type="password"
                required
                minLength={mode === 'sign-up' ? 8 : undefined}
                autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'}
                value={form.password}
                onChange={updateField('password')}
                className="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none focus:border-accent"
              />
            </label>
          </>
        )}
        {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700">{error}</p>}
        {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-700">{notice}</p>}
        {mode === 'sign-in' && authProvider === 'firebase' && phoneMode ? (
          <>
            {!phoneConfirmation ? (
              <>
                <label className="block text-xs font-medium text-dark">
                  Indian mobile number
                  <input
                    type="tel"
                    required
                    autoComplete="tel"
                    placeholder="+91 98765 43210"
                    value={form.phone}
                    onChange={updateField('phone')}
                    className="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none focus:border-accent"
                  />
                </label>
                <button type="button" onClick={requestPhoneCode} disabled={busy} className="w-full rounded-full bg-accent px-4 py-3 text-xs font-semibold text-white disabled:opacity-60">
                  {busy ? 'Sending code…' : 'Send verification code'}
                </button>
              </>
            ) : (
              <>
                <label className="block text-xs font-medium text-dark">
                  SMS verification code
                  <input
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    required
                    value={verificationCode}
                    onChange={(event) => setVerificationCode(event.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none focus:border-accent"
                  />
                </label>
                <button type="button" onClick={confirmPhoneCode} disabled={busy} className="w-full rounded-full bg-accent px-4 py-3 text-xs font-semibold text-white disabled:opacity-60">
                  {busy ? 'Verifying…' : 'Verify and sign in'}
                </button>
              </>
            )}
            <p className="text-center text-[11px] text-muted">We’ll send a one-time code to verify your number.</p>
          </>
        ) : (
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-full bg-accent px-4 py-3 text-xs font-semibold text-white hover:bg-accent/90 disabled:opacity-60"
          >
            {busy ? 'Please wait…' : mode === 'sign-up' ? 'Create account' : 'Sign in'}
          </button>
        )}
      </form>

      {mode === 'sign-in' && authProvider === 'firebase' && (
        <div className="mt-3 space-y-2">
          <button type="button" onClick={signInGoogle} disabled={busy} className="w-full rounded-full border border-line bg-white px-4 py-3 text-xs font-semibold text-dark disabled:opacity-60">
            Continue with Google
          </button>
          <button type="button" onClick={togglePhoneMode} className="w-full rounded-full border border-line px-4 py-3 text-xs font-semibold text-dark">
            {phoneMode ? 'Use email instead' : 'Sign in with phone'}
          </button>
        </div>
      )}

      <div id="firebase-recaptcha" />

      <p className="mt-5 text-center text-xs text-muted">
        {authProvider === 'legacy' ? (
          <button type="button" onClick={toggleAuthProvider} className="font-semibold text-accent hover:underline">
            Use Firebase sign-in
          </button>
        ) : (
          <>
            {mode === 'sign-up' ? 'Already have an account?' : 'New to CHAASRI?'}{' '}
            <button type="button" onClick={() => changeMode(mode === 'sign-up' ? 'sign-in' : 'sign-up')} className="font-semibold text-accent hover:underline">
              {mode === 'sign-up' ? 'Sign in' : 'Create an account'}
            </button>
            {mode === 'sign-in' && (
              <>
                {' · '}
                <button type="button" onClick={toggleAuthProvider} className="font-semibold text-accent hover:underline">
                  Use an existing account
                </button>
              </>
            )}
          </>
        )}
      </p>
    </>
  )
}

export default function AccountPanel({ open, onClose }) {
  const { user, profile } = useAuth()

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-dark/45 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={user ? 'Your account profile' : 'Sign in to CHAASRI'}
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-line bg-cream p-6 shadow-2xl sm:p-8"
      >
        {user
          ? <ProfileEditor key={user.id} user={user} profile={profile} onClose={onClose} />
          : <SignInForm onClose={onClose} />}
      </section>
    </div>
  )
}
