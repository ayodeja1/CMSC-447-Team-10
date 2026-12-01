// Known gaps closed after Phase 8: optional ticket description (UIDD DV-08) and
// 30-day report retention (SDD 3.2).
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { addUser, asUser, denied, freshDb, id, readMigration, rows } from './helpers.mjs'

let db
const admin = id(1), manager = id(2), contractor = id(3), outsiderAdmin = id(4)
const project = id(101), drawing = id(201), revision = id(301)
const insertTicket = "INSERT INTO public.tickets(revision_id,page_no,x_norm,y_norm,title,description,creator_id,status) VALUES ($1,1,0.5,0.5,'T',$2,$3,'Open') RETURNING description"

before(async () => {
  db = await freshDb()
  for (const [uid, role] of [[admin, 'Admin'], [manager, 'Project Manager'], [contractor, 'Contractor'], [outsiderAdmin, 'Admin']]) await addUser(db, uid, role)
  await db.query("INSERT INTO public.projects(project_id,name) VALUES ($1,'A')", [project])
  for (const uid of [admin, manager, contractor]) await db.query('INSERT INTO public.project_memberships VALUES ($1,$2)', [project, uid])
  await db.query("INSERT INTO public.drawings(drawing_id,project_id,title) VALUES ($1,$2,'L1')", [drawing, project])
  await db.query("INSERT INTO public.drawing_revisions(revision_id,drawing_id,revision_no,storage_key,mime_type,page_count,size_bytes) VALUES ($1,$2,1,'k','application/pdf',1,10)", [revision, drawing])
  await db.query("INSERT INTO storage.objects(bucket_id,name,created_at) VALUES ('reports',$1, now() - interval '31 days'),('reports',$2, now() - interval '29 days')", [`${project}/old.pdf`, `${project}/new.pdf`])
})
after(async () => { await db?.close() })

test('DV-08: managers save tickets with an empty description; padded blanks are refused', async () => {
  await asUser(db, manager, async tx => {
    assert.equal((await rows(tx, insertTicket, [revision, '', manager]))[0].description, '')
    assert.equal((await rows(tx, "INSERT INTO public.tickets(revision_id,page_no,x_norm,y_norm,title,creator_id,status) VALUES ($1,1,0.5,0.5,'T',$2,'Open') RETURNING description", [revision, manager]))[0].description, '')
    await denied(tx, insertTicket, [revision, '  ', manager])
    await denied(tx, insertTicket, [revision, 'x'.repeat(4001), manager], /too long/)
  })
})

test('DV-08 rollback fills empty descriptions so the original check can return', async () => {
  const local = await freshDb()
  await addUser(local, manager, 'Project Manager')
  await local.query("INSERT INTO public.projects(project_id,name) VALUES ($1,'A')", [project])
  await local.query('INSERT INTO public.project_memberships VALUES ($1,$2)', [project, manager])
  await local.query("INSERT INTO public.drawings(drawing_id,project_id,title) VALUES ($1,$2,'L1')", [drawing, project])
  await local.query("INSERT INTO public.drawing_revisions(revision_id,drawing_id,revision_no,storage_key,mime_type,page_count,size_bytes) VALUES ($1,$2,1,'k','application/pdf',1,10)", [revision, drawing])
  await local.query(insertTicket, [revision, '', manager])
  await local.exec(await readMigration('20261130_p10_report_retention.rollback.sql'))
  await local.exec(await readMigration('20261129_p9_ticket_description_optional.rollback.sql'))
  assert.deepEqual((await rows(local, 'SELECT description FROM public.tickets')).map(r => r.description), ['No description'])
  await assert.rejects(local.query(insertTicket, [revision, '', manager]))
  await local.close()
})

test('retention: only Admins list reports older than 30 days, and never shorter than 30', async () => {
  await asUser(db, admin, async tx => {
    assert.deepEqual((await rows(tx, 'SELECT name FROM public.expired_reports()')).map(r => r.name), [`${project}/old.pdf`])
    assert.deepEqual((await rows(tx, 'SELECT name FROM public.expired_reports(1)')).map(r => r.name), [`${project}/old.pdf`])
    assert.equal((await rows(tx, 'SELECT name FROM public.expired_reports(60)')).length, 0)
  })
  for (const uid of [manager, contractor]) await asUser(db, uid, tx => denied(tx, 'SELECT * FROM public.expired_reports()'))
  await asUser(db, null, tx => denied(tx, 'SELECT * FROM public.expired_reports()'), 'anon')
})

test('retention: Admins (even non-members) delete expired reports only; nobody deletes fresh ones', async () => {
  await asUser(db, outsiderAdmin, async tx => {
    assert.deepEqual((await rows(tx, "DELETE FROM storage.objects WHERE bucket_id='reports' RETURNING name")).map(r => r.name), [`${project}/old.pdf`])
  })
  for (const uid of [manager, contractor]) {
    await asUser(db, uid, async tx => assert.equal((await rows(tx, "DELETE FROM storage.objects WHERE bucket_id='reports' RETURNING name")).length, 0))
  }
})
