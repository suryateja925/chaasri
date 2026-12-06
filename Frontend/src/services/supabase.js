import { createClient } from '@supabase/supabase-js'
import { firebaseAuth } from './firebase'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isSupabaseConfigured = Boolean(url && anonKey)

export const supabaseProjectRef = url
  ? url.replace(/^https?:\/\//, '').split('.')[0]
  : null

/** Keeps Supabase Auth available for existing accounts during Firebase migration. */
export const legacySupabaseAuth = isSupabaseConfigured
  ? createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null

/**
 * Uses Firebase ID tokens for Firebase users and legacy Supabase sessions for
 * existing accounts. Table access remains restricted by RLS.
 */
export const supabase = isSupabaseConfigured
  ? createClient(url, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      accessToken: async () => {
        if (firebaseAuth?.currentUser) {
          return firebaseAuth.currentUser.getIdToken()
        }

        const { data } = await legacySupabaseAuth.auth.getSession()
        return data.session?.access_token ?? null
      },
    })
  : null

/** Table not found in the PostgREST schema cache => migrations were not applied. */
export const isMissingSchemaError = (error) =>
  Boolean(error && (error.code === 'PGRST205' || error.code === '42P01'))
