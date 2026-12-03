import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { addUser, asUser, denied, freshDb, id, rows } from './helpers.mjs'

let db
const manager = id(2), contractor = id(3), peer = id(4), outsider = id(5)
const project = id(101), archived = id(102), drawing = id(201), oldDrawing = id(202), revision = id(301), oldRevision = id(302)
const stroke = JSON.stringify({ points: [[0.1, 0.2], [0.3, 0.4]] })
const add = (tx, author, page = 1, rev = revision, layer = 'Default') => tx.query('INSERT INTO public.markups(revision_id,page_no,author_id,layer_name,geometry) VALUES ($1,$2,$3,$4,$5) RETURNING markup_id', [rev, page, author, layer, stroke])

before(async () => {
  db = await freshDb('20261125_p5')
  for (const [uid, role] of [[manager, 'Project Manager'], [contractor, 'Contractor'], [peer, 'Contractor'], [outsider, 'Contractor']]) await addUser(db, uid, role)
  await db.query("INSERT INTO public.projects(project_id,name) VALUES ($1,'A')", [project])
  await db.query("INSERT INTO public.projects(project_id,name,archived_at) VALUES ($1,'Old',now())", [archived])
  for (const uid of [manager, contractor, peer]) await db.query('INSERT INTO public.project_memberships VALUES ($1,$2),($3,$2)', [project, uid, archived])
  await db.query("INSERT INTO public.drawings(drawing_id,project_id,title) VALUES ($1,$2,'L1'),($3,$4,'Old')", [drawing, project, oldDrawing, archived])
  await db.query("INSERT INTO public.drawing_revisions(revision_id,drawing_id,revision_no,storage_key,mime_type,page_count,size_bytes) VALUES ($1,$2,1,'k1','application/pdf',2,10),($3,$4,1,'k2','application/pdf',1,10)", [revision, drawing, oldRevision, oldDrawing])
})
after(async () => { await db?.close() })

test('members save markups on valid pages as themselves', () => asUser(db, contractor, async tx => {
  assert.equal((await add(tx, contractor, 2, revision, 'Field notes')).rows.length, 1)
  await denied(tx, 'INSERT INTO public.markups(revision_id,page_no,author_id,geometry) VALUES ($1,3,$2,$3)', [revision, contractor, stroke])
  await denied(tx, 'INSERT INTO public.markups(revision_id,page_no,author_id,geometry) VALUES ($1,1,$2,$3)', [revision, peer, stroke])
  await denied(tx, 'INSERT INTO public.markups(revision_id,page_no,author_id,geometry) VALUES ($1,1,$2,$3)', [oldRevision, contractor, stroke])
  await denied(tx, "INSERT INTO public.markups(revision_id,page_no,author_id,layer_name,geometry) VALUES ($1,1,$2,' ',$3)", [revision, contractor, stroke])
  await denied(tx, "INSERT INTO public.markups(revision_id,page_no,author_id,geometry) VALUES ($1,1,$2,'[1,2]')", [revision, contractor])
}))

test('non-members and anon cannot read or write markups', async () => {
  await db.query('INSERT INTO public.markups(revision_id,page_no,author_id,geometry) VALUES ($1,1,$2,$3)', [revision, contractor, stroke])
  await asUser(db, outsider, async tx => {
    assert.equal((await rows(tx, 'SELECT * FROM public.markups')).length, 0)
    await denied(tx, 'INSERT INTO public.markups(revision_id,page_no,author_id,geometry) VALUES ($1,1,$2,$3)', [revision, outsider, stroke])
  })
  await asUser(db, null, tx => denied(tx, 'SELECT * FROM public.markups'), 'anon')
  await asUser(db, peer, async tx => assert.equal((await rows(tx, 'SELECT * FROM public.markups')).length, 1))
})

test('authors delete their own markups; managers delete any; others cannot', async () => {
  await asUser(db, peer, async tx => assert.equal((await tx.query('DELETE FROM public.markups RETURNING markup_id')).rows.length, 0))
  await asUser(db, contractor, async tx => assert.equal((await tx.query('DELETE FROM public.markups RETURNING markup_id')).rows.length, 1))
  await asUser(db, manager, async tx => assert.equal((await tx.query('DELETE FROM public.markups RETURNING markup_id')).rows.length, 1))
  await asUser(db, contractor, tx => denied(tx, "UPDATE public.markups SET layer_name='x'"))
})
