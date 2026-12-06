import 'dotenv/config'
import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.SUPABASE_URL
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
const adminEmail = process.env.CHAASRI_ADMIN_EMAIL?.trim().toLowerCase()
const firebaseUid = process.env.CHAASRI_ADMIN_FIREBASE_UID?.trim()

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Backend/.env.')
}

if (Boolean(adminEmail) === Boolean(firebaseUid)) {
  throw new Error('Set exactly one of CHAASRI_ADMIN_EMAIL or CHAASRI_ADMIN_FIREBASE_UID in Backend/.env.')
}

if (firebaseUid && (firebaseUid.length > 128 || /\s/.test(firebaseUid))) {
  throw new Error('CHAASRI_ADMIN_FIREBASE_UID must be a valid Firebase UID.')
}

if (!process.argv.includes('--confirm')) {
  throw new Error('Promotion requires explicit confirmation: npm run promote-admin -- --confirm')
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

async function findAuthUserByEmail(email) {
  for (let page = 1; ; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) throw error

    const matchingUser = data.users.find((user) => user.email?.toLowerCase() === email)
    if (matchingUser) return matchingUser
    if (data.users.length < 1000) return null
  }
}

async function findConfiguredUserId() {
  if (firebaseUid) {
    const { data, error } = await supabase
      .from('firebase_identities')
      .select('user_id')
      .eq('firebase_uid', firebaseUid)
      .maybeSingle()
    if (error) throw error
    if (!data) {
      throw new Error('No Firebase profile mapping found. Sign in through the customer app first.')
    }
    return data.user_id
  }

  const user = await findAuthUserByEmail(adminEmail)
  if (!user) {
    throw new Error('No account found for CHAASRI_ADMIN_EMAIL. Register that address in the customer app first.')
  }
  return user.id
}

async function promoteConfiguredAdmin() {
  const userId = await findConfiguredUserId()
  const { data: admins, error: adminsError } = await supabase
    .from('user_roles')
    .select('user_id')
    .eq('role', 'admin')
  if (adminsError) throw adminsError

  const otherAdmin = admins.find((admin) => admin.user_id !== userId)
  if (otherAdmin) {
    throw new Error('A different administrator already exists. Resolve ownership before changing admin access.')
  }

  const { data: role, error: roleError } = await supabase
    .from('user_roles')
    .select('user_id,role')
    .eq('user_id', userId)
    .maybeSingle()
  if (roleError) throw roleError

  const result = role
    ? await supabase.from('user_roles').update({ role: 'admin', updated_at: new Date().toISOString() }).eq('user_id', userId)
    : await supabase.from('user_roles').insert({ user_id: userId, role: 'admin' })
  if (result.error) throw result.error

  console.log(firebaseUid
    ? 'Administrator access confirmed for the configured Firebase UID.'
    : `Administrator access confirmed for ${adminEmail}.`)
}

promoteConfiguredAdmin().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Unable to promote administrator.')
  process.exitCode = 1
})
