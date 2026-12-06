import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
} from '@firebase/auth'
import { AuthContext } from './auth-context'
import { firebaseAuth, isFirebaseConfigured } from '../services/firebase'
import { legacySupabaseAuth, supabase } from '../services/supabase'

const NOT_CONFIGURED = { error: { message: 'Configure Firebase and Supabase environment variables first.' } }

const errorResult = (error) => ({ error: { message: error instanceof Error ? error.message : error?.message ?? 'Authentication failed.' } })

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [role, setRole] = useState('customer')
  const [loading, setLoading] = useState(Boolean(supabase))
  const [profileError, setProfileError] = useState('')
  const requestId = useRef(0)

  const loadProfile = useCallback(async (user) => {
    if (!supabase || !user?.id) return { profile: null, role: 'customer' }

    const [profileResult, roleResult] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
      supabase.from('user_roles').select('role').eq('user_id', user.id).maybeSingle(),
    ])

    if (profileResult.error) throw profileResult.error
    if (roleResult.error) throw roleResult.error

    return {
      profile: profileResult.data ?? {
        id: user.id,
        email: user.email,
        full_name: user.user_metadata?.full_name ?? '',
        phone: user.user_metadata?.phone ?? '',
      },
      role: roleResult.data?.role ?? 'customer',
    }
  }, [])

  const applySession = useCallback(async (nextSession, provider = 'supabase') => {
    const currentRequest = ++requestId.current
    setProfileError('')

    if (!nextSession?.user) {
      setSession(null)
      setProfile(null)
      setRole('customer')
      setLoading(false)
      return
    }

    setLoading(true)
    setSession(null)
    setProfile(null)
    setRole('customer')
    let user = nextSession.user

    try {
      if (provider === 'firebase') {
        if (!supabase) throw new Error('Supabase is not configured.')
        user = {
          id: null,
          firebaseUid: nextSession.user.uid,
          email: nextSession.user.email,
          phone: nextSession.user.phoneNumber,
          user_metadata: {
            full_name: nextSession.user.displayName ?? '',
            phone: nextSession.user.phoneNumber ?? '',
            avatar_url: nextSession.user.photoURL ?? '',
          },
        }
        const { data: userId, error } = await supabase.rpc('ensure_firebase_user')
        if (error) throw error
        if (typeof userId !== 'string' || !userId) {
          throw new Error('Supabase did not return an account ID for this Firebase user.')
        }
        user = { ...user, id: userId }
      }

      const account = await loadProfile(user)
      if (currentRequest !== requestId.current) return
      setSession({ user, provider })
      setProfile(account.profile)
      setRole(account.role)
    } catch (error) {
      if (currentRequest !== requestId.current) return
      setSession({ user, provider })
      setProfile(null)
      setRole('customer')
      setProfileError(error instanceof Error ? error.message : error?.message ?? 'Unable to load account permissions.')
    } finally {
      if (currentRequest === requestId.current) setLoading(false)
    }
  }, [loadProfile])

  useEffect(() => {
    if (!supabase || !legacySupabaseAuth) {
      return undefined
    }

    let active = true
    let firebaseInitialized = !firebaseAuth
    const applyIfActive = (nextSession, provider) => {
      if (active) void applySession(nextSession, provider)
    }

    const legacyListener = legacySupabaseAuth.auth.onAuthStateChange((_event, nextSession) => {
      queueMicrotask(() => {
        if (firebaseInitialized && !firebaseAuth?.currentUser) applyIfActive(nextSession, 'supabase')
      })
    })

    const restoreLegacySession = async () => {
      try {
        const { data, error } = await legacySupabaseAuth.auth.getSession()
        if (error) throw error
        applyIfActive(data.session, 'supabase')
      } catch (error) {
        if (!active) return
        setProfileError(error instanceof Error ? error.message : error?.message ?? 'Unable to restore the saved session.')
        setLoading(false)
      }
    }

    const firebaseUnsubscribe = firebaseAuth
      ? onAuthStateChanged(firebaseAuth, (firebaseUser) => {
          firebaseInitialized = true
          if (firebaseUser) {
            applyIfActive({ user: firebaseUser }, 'firebase')
          } else {
            void restoreLegacySession()
          }
        }, (error) => {
          if (!active) return
          setProfileError(error.message)
          setLoading(false)
        })
      : null

    if (!firebaseAuth) void restoreLegacySession()

    return () => {
      active = false
      requestId.current += 1
      legacyListener.data.subscription.unsubscribe()
      firebaseUnsubscribe?.()
    }
  }, [applySession])

  const refreshProfile = useCallback(async () => {
    if (!session?.user?.id) return
    const currentRequest = requestId.current
    const account = await loadProfile(session.user)
    if (currentRequest === requestId.current) {
      setProfile(account.profile)
      setRole(account.role)
      setProfileError('')
    }
  }, [loadProfile, session])

  const value = useMemo(() => ({
    session,
    user: session?.user ?? null,
    profile,
    role,
    isAdmin: role === 'admin',
    loading,
    profileError,
    signIn: async (email, password) => {
      if (!firebaseAuth || !isFirebaseConfigured) return NOT_CONFIGURED
      try {
        return { data: await signInWithEmailAndPassword(firebaseAuth, email, password), error: null }
      } catch (error) {
        return errorResult(error)
      }
    },
    signInWithGoogle: async () => {
      if (!firebaseAuth || !isFirebaseConfigured) return NOT_CONFIGURED
      try {
        return { data: await signInWithPopup(firebaseAuth, new GoogleAuthProvider()), error: null }
      } catch (error) {
        return errorResult(error)
      }
    },
    signInWithLegacy: async (email, password) => {
      if (!legacySupabaseAuth) return NOT_CONFIGURED
      try {
        if (firebaseAuth?.currentUser) await firebaseSignOut(firebaseAuth)
        return await legacySupabaseAuth.auth.signInWithPassword({ email, password })
      } catch (error) {
        return errorResult(error)
      }
    },
    signUp: async ({ email, password, fullName, phone }) => {
      if (!firebaseAuth || !supabase || !isFirebaseConfigured) return NOT_CONFIGURED
      try {
        const credential = await createUserWithEmailAndPassword(firebaseAuth, email, password)
        await updateProfile(credential.user, { displayName: fullName.trim() })
        await credential.user.getIdToken(true)

        const { data: userId, error: provisionError } = await supabase.rpc('ensure_firebase_user')
        if (provisionError) throw provisionError
        if (phone.trim()) {
          const { error: profileError } = await supabase
            .from('profiles')
            .update({ phone: phone.trim() })
            .eq('id', userId)
          if (profileError) throw profileError
        }

        return { data: { user: credential.user }, error: null }
      } catch (error) {
        return errorResult(error)
      }
    },
    signOut: async () => {
      const errors = []
      try {
        if (legacySupabaseAuth) {
          const { error } = await legacySupabaseAuth.auth.signOut()
          if (error) errors.push(error)
        }
      } catch (error) {
        errors.push(error)
      }
      try {
        if (firebaseAuth?.currentUser) await firebaseSignOut(firebaseAuth)
      } catch (error) {
        errors.push(error)
      }
      return errors.length ? errorResult(errors[0]) : { error: null }
    },
    resetPassword: async (email) => {
      if (!firebaseAuth || !isFirebaseConfigured) return NOT_CONFIGURED
      try {
        await sendPasswordResetEmail(firebaseAuth, email)
        return { error: null }
      } catch (error) {
        return errorResult(error)
      }
    },
    refreshProfile,
  }), [session, profile, role, loading, profileError, refreshProfile])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
