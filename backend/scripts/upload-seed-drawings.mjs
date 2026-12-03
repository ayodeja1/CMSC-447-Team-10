// Uploads the fixture drawing to the two Storage paths created by
// database/seed/test-project.sql. It signs in as the seeded Admin (or Project
// Manager) with the publishable key, so Storage RLS applies exactly as in the app.
//
//   SEED_EMAIL=you@example.com SEED_PASSWORD='…' npm run seed:drawings
//
// Reads SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY from backend/.env. Never use a
// service-role or secret key here; the script refuses one.
import 'dotenv/config'
import { readFile } from 'node:fs/promises'
import { createClient } from '@supabase/supabase-js'

const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_PUBLISHABLE_KEY
const email = process.env.SEED_EMAIL, password = process.env.SEED_PASSWORD
if (!url || !key) { console.error('Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in backend/.env'); process.exit(1) }
if (key.startsWith('sb_secret_') || /service_role/.test(Buffer.from(key.split('.')[1] || '', 'base64url').toString())) { console.error('Refusing a secret/service-role key. Use the publishable key.'); process.exit(1) }
if (!email || !password) { console.error('Set SEED_EMAIL and SEED_PASSWORD for the seeded Admin or Project Manager account.'); process.exit(1) }

const project = '5e3d0000-0000-4000-8000-000000000101'
const paths = [`${project}/5e3d0000-0000-4000-8000-000000000201/rev-1-seed.pdf`, `${project}/5e3d0000-0000-4000-8000-000000000203/rev-1-seed.pdf`]
const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
const { error: signInError } = await client.auth.signInWithPassword({ email, password })
if (signInError) { console.error('Sign-in failed:', signInError.message); process.exit(1) }
const file = await readFile(new URL('../test/fixtures/sprint2-permission-test.pdf', import.meta.url))
let failed = false
for (const path of paths) {
  const { error } = await client.storage.from('drawings').upload(path, file, { contentType: 'application/pdf', upsert: false })
  if (!error) console.log('uploaded  drawings/' + path)
  else if (/exists|duplicate/i.test(error.message)) console.log('present   drawings/' + path)
  else { failed = true; console.error('failed    drawings/' + path + ': ' + error.message) }
}
await client.auth.signOut()
process.exit(failed ? 1 : 0)
