import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { addUser, asUser, denied, freshDb, id, rows } from './helpers.mjs'

let db
const admin = id(1), manager = id(2), contractor = id(3), outsider = id(4)
const project = id(101), archived = id(102), otherProject = id(103)
const drawing = id(201), archivedDrawing = id(202)
const key = `${project}/${drawing}/rev-a.pdf`

before(async () => {
  db = await freshDb('20261124_p4')
  for (const [uid, role] of [[admin, 'Admin'], [manager, 'Project Manager'], [contractor, 'Contractor'], [outsider, 'Project Manager']]) await addUser(db, uid, role)
  await db.query("INSERT INTO public.projects(project_id,name) VALUES ($1,'A'),($2,'Other')", [project, otherProject])
  await db.query("INSERT INTO public.projects(project_id,name,archived_at) VALUES ($1,'Old',now())", [archived])
  for (const uid of [admin, manager, contractor]) await db.query('INSERT INTO public.project_memberships VALUES ($1,$2),($3,$2)', [project, uid, archived])
  await db.query('INSERT INTO public.project_memberships VALUES ($1,$2)', [otherProject, outsider])
  await db.query("INSERT INTO public.drawings(drawing_id,project_id,title,discipline,sheet_number) VALUES ($1,$2,'Level 1','Architectural','A-101'),($3,$4,'Old sheet','General','')", [drawing, project, archivedDrawing, archived])
})
after(async () => { await db?.close() })

const upload = (tx, name, bucket = 'drawings') => tx.query('INSERT INTO storage.objects(bucket_id,name,owner) VALUES ($1,$2,auth.uid())', [bucket, name])
const addRevision = (tx, uid, storageKey = key, drawingId = drawing) => tx.query(
  "INSERT INTO public.drawing_revisions(drawing_id,storage_key,mime_type,page_count,size_bytes,uploaded_by) VALUES ($1,$2,'application/pdf',1,100,$3) RETURNING revision_no", [drawingId, storageKey, uid])

test('managers create sheets with a discipline and unique sheet number; contractors cannot', async () => {
  await asUser(db, manager, async tx => {
    await tx.query("INSERT INTO public.drawings(project_id,title,discipline,sheet_number) VALUES ($1,'Framing','Structural','S-101')", [project])
    await denied(tx, "INSERT INTO public.drawings(project_id,title,discipline,sheet_number) VALUES ($1,'Dup','Structural','A-101')", [project], /duplicate|unique/)
    await denied(tx, "INSERT INTO public.drawings(project_id,title,discipline) VALUES ($1,'Bad','Interior')", [project])
    await denied(tx, "INSERT INTO public.drawings(project_id,title) VALUES ($1,'Archived')", [archived])
    await denied(tx, "INSERT INTO public.drawings(project_id,title) VALUES ($1,'Not mine')", [otherProject])
  })
  await asUser(db, contractor, tx => denied(tx, "INSERT INTO public.drawings(project_id,title) VALUES ($1,'Nope')", [project]))
})

test('revisions require the stored file first, then number themselves', () => asUser(db, manager, async tx => {
  await denied(tx, "INSERT INTO public.drawing_revisions(drawing_id,storage_key,mime_type,page_count,size_bytes,uploaded_by) VALUES ($1,$2,'application/pdf',1,100,$3)", [drawing, key, manager])
  await upload(tx, key)
  assert.equal((await addRevision(tx, manager)).rows[0].revision_no, 1)
  await upload(tx, `${project}/${drawing}/rev-b.pdf`)
  assert.equal((await addRevision(tx, manager, `${project}/${drawing}/rev-b.pdf`)).rows[0].revision_no, 2)
  await upload(tx, `${project}/${drawing}/rev-c.pdf`)
  await denied(tx, "INSERT INTO public.drawing_revisions(drawing_id,storage_key,mime_type,page_count,size_bytes,uploaded_by) VALUES ($1,$2,'application/pdf',1,100,$3)", [drawing, `${project}/${drawing}/rev-c.pdf`, admin])
}))

test('object uploads must sit under a sheet of a writable project the manager belongs to', async () => {
  await asUser(db, manager, async tx => {
    await denied(tx, 'INSERT INTO storage.objects(bucket_id,name) VALUES ($1,$2)', ['drawings', `${otherProject}/${drawing}/x.pdf`])
    await denied(tx, 'INSERT INTO storage.objects(bucket_id,name) VALUES ($1,$2)', ['drawings', `${archived}/${archivedDrawing}/x.pdf`])
    await denied(tx, 'INSERT INTO storage.objects(bucket_id,name) VALUES ($1,$2)', ['drawings', `${project}/${id(999)}/x.pdf`])
    await denied(tx, 'INSERT INTO storage.objects(bucket_id,name) VALUES ($1,$2)', ['drawings', `not-a-uuid/${drawing}/x.pdf`])
  })
  await asUser(db, contractor, tx => denied(tx, 'INSERT INTO storage.objects(bucket_id,name) VALUES ($1,$2)', ['drawings', key]))
})

test('members read drawing files; non-members and anon cannot; unreferenced uploads can be cleaned up', async () => {
  await db.query("INSERT INTO storage.objects(bucket_id,name) VALUES ('drawings',$1),('drawings',$2)", [key, `${project}/${drawing}/orphan.pdf`])
  await db.query("INSERT INTO public.drawing_revisions(drawing_id,revision_no,storage_key,mime_type,page_count,size_bytes,uploaded_by) VALUES ($1,1,$2,'application/pdf',1,100,$3)", [drawing, key, manager])
  await asUser(db, contractor, async tx => assert.equal((await rows(tx, "SELECT name FROM storage.objects WHERE bucket_id='drawings'")).length, 2))
  await asUser(db, outsider, async tx => assert.equal((await rows(tx, "SELECT name FROM storage.objects WHERE bucket_id='drawings'")).length, 0))
  await asUser(db, null, async tx => assert.equal((await rows(tx, 'SELECT name FROM storage.objects')).length, 0), 'anon')
  await asUser(db, manager, async tx => {
    assert.equal((await tx.query('DELETE FROM storage.objects WHERE name=$1 RETURNING name', [`${project}/${drawing}/orphan.pdf`])).rows.length, 1)
    assert.equal((await tx.query('DELETE FROM storage.objects WHERE name=$1 RETURNING name', [key])).rows.length, 0)
  })
  await asUser(db, contractor, async tx => assert.equal((await tx.query('DELETE FROM storage.objects RETURNING name')).rows.length, 0))
})

test('the drawings bucket is private with the 50 MB limit and drawing types', async () => {
  const [bucket] = await rows(db, "SELECT * FROM storage.buckets WHERE id='drawings'")
  assert.equal(bucket.public, false); assert.equal(Number(bucket.file_size_limit), 52428800)
  assert.deepEqual(bucket.allowed_mime_types, ['application/pdf', 'image/png', 'image/jpeg'])
})
