// "Build" for the database package: applies every migration in order to a
// fresh local PGlite database built from tests/schema.sql, then rolls back the
// migrations that have rollback files (newest first) and reapplies them.
// Nothing here touches a live Supabase project.
import { readdir, readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const dir = new URL('../migrations/', import.meta.url)
const names = (await readdir(dir)).filter(name => name.endsWith('.sql') && !name.endsWith('.rollback.sql')).sort()
const read = name => readFile(new URL(name, dir), 'utf8')
const db = new PGlite()
await db.exec(await readFile(new URL('../tests/schema.sql', import.meta.url), 'utf8'))
await db.query("INSERT INTO public.roles(role_id,name) VALUES (gen_random_uuid(),'Admin'),(gen_random_uuid(),'Project Manager'),(gen_random_uuid(),'Contractor')")
for (const name of names) { await db.exec(await read(name)); console.log('applied  ', name) }
const reversible = []
for (const name of [...names].reverse()) {
  const rollback = name.replace(/\.sql$/, '.rollback.sql')
  if (!(await readdir(dir)).includes(rollback)) break
  await db.exec(await read(rollback)); reversible.unshift(name); console.log('rolled back', name)
}
for (const name of reversible) { await db.exec(await read(name)); console.log('reapplied', name) }
await db.close()
console.log(`OK: ${names.length} migrations apply cleanly; ${reversible.length} verified reversible.`)
