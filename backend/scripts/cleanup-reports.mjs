// Report retention (SDD 3.2: reports are kept 30 days). Signs in as an Admin
// with the publishable key, asks the database which reports are expired
// (public.expired_reports, Admin-only) and removes them through the Storage API,
// which deletes the files as well as their rows. Never uses a secret key.
//
//   CLEANUP_ADMIN_EMAIL=… CLEANUP_ADMIN_PASSWORD=… npm run cleanup:reports [-- --dry-run]
//
// Reads SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY from the environment or
// backend/.env. REPORT_RETENTION_DAYS may lengthen (never shorten) the 30 days.
import { createClient } from '@supabase/supabase-js'
import { pathToFileURL } from 'node:url'

export async function cleanupReports({ url, key, email, password, days = 30, dryRun = false, log = console.log }) {
  if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY')
  if (key.startsWith('sb_secret_') || /service_role/.test(Buffer.from(key.split('.')[1] || '', 'base64url').toString())) throw new Error('Refusing a secret/service-role key. Use the publishable key.')
  if (!email || !password) throw new Error('Set CLEANUP_ADMIN_EMAIL and CLEANUP_ADMIN_PASSWORD for an Admin account')
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error: signInError } = await client.auth.signInWithPassword({ email, password })
  if (signInError) throw new Error('Sign-in failed: ' + signInError.message)
  try {
    const { data, error } = await client.rpc('expired_reports', { retention_days: days })
    if (error) throw new Error('Could not list expired reports (is this account an Admin?): ' + error.message)
    const names = (data || []).map(row => row.name)
    log(`${names.length} report(s) older than ${Math.max(days, 30)} days${dryRun ? ' (dry run, nothing deleted)' : ''}`)
    if (dryRun || !names.length) return { expired: names.length, deleted: 0 }
    let deleted = 0
    for (let i = 0; i < names.length; i += 100) {
      const batch = names.slice(i, i + 100)
      const { data: removed, error: removeError } = await client.storage.from('reports').remove(batch)
      if (removeError) throw new Error('Storage refused the delete: ' + removeError.message)
      deleted += removed?.length || 0
    }
    log(`deleted ${deleted} report(s)`)
    return { expired: names.length, deleted }
  } finally { await client.auth.signOut().catch(() => undefined) }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  await import('dotenv/config')
  cleanupReports({
    url: process.env.SUPABASE_URL, key: process.env.SUPABASE_PUBLISHABLE_KEY,
    email: process.env.CLEANUP_ADMIN_EMAIL, password: process.env.CLEANUP_ADMIN_PASSWORD,
    days: Number(process.env.REPORT_RETENTION_DAYS || 30), dryRun: process.argv.includes('--dry-run'),
  }).then(() => process.exit(0), error => { console.error(error.message); process.exit(1) })
}
