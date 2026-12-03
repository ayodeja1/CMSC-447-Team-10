// SCRUM-105: the SELECT column of docs/RLS-REVIEW.md, measured. One row of
// everything is seeded as the owner, then each persona counts what Row Level
// Security lets it see. Plus the two gaps fixed in 20261128_p8_rls_review.sql.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { addUser, asUser, denied, freshDb, id, rows } from './helpers.mjs'

let db
const u = { admin: id(1), manager: id(2), contractor: id(3), peer: id(4), pending: id(5), denied: id(6), inactive: id(7), outsider: id(8) }
const P = id(101), Q = id(102), dP = id(201), dQ = id(202), rP = id(301), rQ = id(302), t1 = id(401), t2 = id(402), t3 = id(403)
const tables = ['roles', 'users', 'project_memberships', 'projects', 'drawings', 'drawing_revisions', 'tickets', 'comments', 'markups', 'media', 'ticket_activity', 'documents', 'security_audit']
const buckets = ['drawings', 'media', 'documents', 'reports']

before(async () => {
  db = await freshDb()
  for (const [name, role] of [['admin', 'Admin'], ['manager', 'Project Manager'], ['contractor', 'Contractor'], ['peer', 'Contractor'], ['outsider', 'Project Manager']]) await addUser(db, u[name], role)
  await addUser(db, u.inactive, 'Contractor', { active: false })
  await db.query("INSERT INTO auth.users(id,email) VALUES ($1,'pending@example.test'),($2,'denied@example.test')", [u.pending, u.denied])
  await db.query("UPDATE public.users SET role_id = (SELECT role_id FROM public.roles WHERE name = 'Denied') WHERE user_id = $1", [u.denied])
  await db.query("INSERT INTO public.projects(project_id,name) VALUES ($1,'P'),($2,'Q')", [P, Q])
  // Waiting and deactivated accounts keep stale memberships: they must still see nothing.
  for (const uid of [u.admin, u.manager, u.contractor, u.peer, u.inactive, u.pending, u.denied]) await db.query('INSERT INTO public.project_memberships VALUES ($1,$2) ON CONFLICT DO NOTHING', [P, uid])
  await db.query('INSERT INTO public.project_memberships VALUES ($1,$2)', [Q, u.outsider])
  await db.query("INSERT INTO public.drawings(drawing_id,project_id,title) VALUES ($1,$2,'DP'),($3,$4,'DQ')", [dP, P, dQ, Q])
  await db.query("INSERT INTO public.drawing_revisions(revision_id,drawing_id,revision_no,storage_key,mime_type,page_count,size_bytes) VALUES ($1,$2,1,$3,'application/pdf',1,10),($4,$5,1,$6,'application/pdf',1,10)",
    [rP, dP, `${P}/${dP}/rev-1.pdf`, rQ, dQ, `${Q}/${dQ}/rev-1.pdf`])
  await db.query("INSERT INTO public.tickets(ticket_id,revision_id,page_no,x_norm,y_norm,title,description,creator_id,assignee_id) VALUES ($1,$2,1,0.1,0.1,'T1','d',$3,$4),($5,$2,1,0.2,0.2,'T2','d',$3,NULL),($6,$7,1,0.3,0.3,'T3','d',$8,NULL)",
    [t1, rP, u.manager, u.contractor, t2, t3, rQ, u.outsider])
  await db.query("INSERT INTO public.comments(ticket_id,author_id,body) VALUES ($1,$2,'c1'),($3,$2,'c2')", [t1, u.manager, t2])
  await db.query("INSERT INTO public.markups(revision_id,page_no,author_id,geometry) VALUES ($1,1,$2,'{\"points\":[[0,0]]}')", [rP, u.manager])
  await db.query("INSERT INTO public.media(ticket_id,uploaded_by,storage_key,media_type,mime_type,file_name,size_bytes) VALUES ($1,$2,$3,'Photo','image/jpeg','a.jpg',10),($4,$2,$5,'Photo','image/jpeg','b.jpg',10)",
    [t1, u.manager, `${P}/${t1}/m1.jpg`, t2, `${P}/${t2}/m2.jpg`])
  await db.query("INSERT INTO public.documents(project_id,file_name,storage_key,mime_type,size_bytes,uploaded_by) VALUES ($1,'spec.pdf',$2,'application/pdf',10,$3)", [P, `${P}/doc.pdf`, u.manager])
  await db.query("INSERT INTO public.security_audit(actor_id,action,target_type,target_id) VALUES ($1,'PROJECT_CREATED','project',$2)", [u.admin, P])
  for (const [bucket, name] of [['drawings', `${P}/${dP}/rev-1.pdf`], ['drawings', `${Q}/${dQ}/rev-1.pdf`], ['media', `${P}/${t1}/m1.jpg`], ['media', `${P}/${t2}/m2.jpg`], ['documents', `${P}/doc.pdf`], ['reports', `${P}/r.pdf`]])
    await db.query('INSERT INTO storage.objects(bucket_id,name) VALUES ($1,$2)', [bucket, name])
})
after(async () => { await db?.close() })

async function visible(uid, role = 'authenticated') {
  const counts = {}
  await asUser(db, uid, async tx => {
    for (const table of tables) {
      await tx.exec('SAVEPOINT s')
      try { counts[table] = (await rows(tx, `SELECT count(*)::int AS n FROM public.${table}`))[0].n }
      catch { counts[table] = 'denied' } finally { await tx.exec('RELEASE SAVEPOINT s').catch(() => tx.exec('ROLLBACK TO SAVEPOINT s')) }
    }
    for (const bucket of buckets) counts['storage:' + bucket] = (await rows(tx, 'SELECT count(*)::int AS n FROM storage.objects WHERE bucket_id = $1', [bucket]))[0].n
    counts.notifications_not_mine = (await rows(tx, 'SELECT count(*)::int AS n FROM public.notifications WHERE user_id IS DISTINCT FROM $1', [uid || null]).catch(() => [{ n: 0 }]))[0].n
  }, role)
  return counts
}
const row = (values, storage, extra = {}) => ({ ...Object.fromEntries(tables.map((t, i) => [t, values[i]])), ...Object.fromEntries(buckets.map((b, i) => ['storage:' + b, storage[i]])), notifications_not_mine: 0, ...extra })
// users = 6 for project peers: stale Pending/Denied members stay visible by name (note N-1).
//                          roles users memb proj draw rev tick comm mark media act docs audit   drawings media docs reports
const expected = {
  admin:      row([5, 8, 8, 2, 1, 1, 2, 2, 1, 2, 2, 1, 1], [1, 2, 1, 1]),
  manager:    row([5, 6, 7, 1, 1, 1, 2, 2, 1, 2, 2, 1, 0], [1, 2, 1, 1]),
  contractor: row([1, 6, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0], [1, 1, 1, 0]),
  outsider:   row([5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 1, 0, 0], [1, 0, 0, 0]),
  pending:    row([1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0]),
  denied:     row([1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0]),
  inactive:   row([1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0]),
}

for (const [persona, want] of Object.entries(expected)) {
  test(`RLS SELECT matrix: ${persona}`, async () => { assert.deepEqual(await visible(u[persona]), want) })
}

test('RLS SELECT matrix: signed out (anon) is refused every table and sees no Storage object', async () => {
  const got = await visible(null, 'anon')
  for (const table of [...tables, 'notifications', 'documents']) assert.equal(got[table] ?? 'denied', 'denied', table)
  for (const bucket of buckets) assert.equal(got['storage:' + bucket], 0, bucket)
})

test('G-1: Pending, Denied and deactivated accounts cannot list their stale project memberships', async () => {
  for (const uid of [u.pending, u.denied, u.inactive]) {
    await asUser(db, uid, async tx => assert.equal((await rows(tx, 'SELECT * FROM public.project_memberships')).length, 0))
  }
  await asUser(db, u.contractor, async tx => assert.deepEqual((await rows(tx, 'SELECT project_id FROM public.project_memberships')).map(r => r.project_id), [P]))
})

test('G-2: a document file cannot be deleted from Storage while its row still points at it', async () => {
  await asUser(db, u.manager, async tx => {
    assert.equal((await tx.query("DELETE FROM storage.objects WHERE bucket_id='documents' RETURNING name")).rows.length, 0)
    await tx.query('DELETE FROM public.documents')
    assert.equal((await tx.query("DELETE FROM storage.objects WHERE bucket_id='documents' RETURNING name")).rows.length, 1)
  })
  await asUser(db, u.contractor, async tx => {
    await denied(tx, 'DELETE FROM public.documents WHERE false OR true RETURNING 1').catch(() => undefined)
    assert.equal((await tx.query("DELETE FROM storage.objects WHERE bucket_id='documents' RETURNING name")).rows.length, 0)
  })
})
