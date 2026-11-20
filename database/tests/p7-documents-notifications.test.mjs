import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { addUser, asUser, denied, freshDb, id, rows } from './helpers.mjs'

let db
const admin = id(1), manager = id(2), contractor = id(3), peer = id(4), outsider = id(5), newcomer = id(6)
const project = id(101), otherProject = id(102), drawing = id(201), revision = id(301), ticket = id(401)
const doc = (name = 'spec.pdf') => `${project}/${id(800)}-${name}`

before(async () => {
  db = await freshDb('20261127_p7')
  for (const [uid, role] of [[admin, 'Admin'], [manager, 'Project Manager'], [contractor, 'Contractor'], [peer, 'Contractor'], [outsider, 'Project Manager']]) await addUser(db, uid, role)
  await db.query("INSERT INTO auth.users(id,email) VALUES ($1,'new@example.test')", [newcomer]) // sign-up trigger makes a Pending profile
  await db.query("INSERT INTO public.projects(project_id,name) VALUES ($1,'A'),($2,'B')", [project, otherProject])
  for (const uid of [admin, manager, contractor, peer]) await db.query('INSERT INTO public.project_memberships VALUES ($1,$2)', [project, uid])
  await db.query('INSERT INTO public.project_memberships VALUES ($1,$2)', [otherProject, outsider])
  await db.query("INSERT INTO public.drawings(drawing_id,project_id,title) VALUES ($1,$2,'L1')", [drawing, project])
  await db.query("INSERT INTO public.drawing_revisions(revision_id,drawing_id,revision_no,storage_key,mime_type,page_count,size_bytes) VALUES ($1,$2,1,'k','application/pdf',1,10)", [revision, drawing])
  await db.query("INSERT INTO public.tickets(ticket_id,revision_id,page_no,x_norm,y_norm,title,description,creator_id) VALUES ($1,$2,1,0.2,0.2,'Door','Hinge',$3)", [ticket, revision, manager])
  await db.query('DELETE FROM public.notifications') // approvals made while seeding users
})
after(async () => { await db?.close() })
const inbox = async uid => { let list; await asUser(db, uid, async tx => { list = await rows(tx, 'SELECT kind, message, read_at FROM public.notifications ORDER BY created_at') }); return list }

test('managers upload and delete project documents after storing the file; members only read', async () => {
  await asUser(db, manager, async tx => {
    await denied(tx, "INSERT INTO public.documents(project_id,file_name,storage_key,mime_type,size_bytes,uploaded_by) VALUES ($1,'spec.pdf',$2,'application/pdf',10,$3)", [project, doc(), manager])
    await tx.query("INSERT INTO storage.objects(bucket_id,name) VALUES ('documents',$1)", [doc()])
    await tx.query("INSERT INTO public.documents(project_id,file_name,storage_key,mime_type,size_bytes,uploaded_by) VALUES ($1,'spec.pdf',$2,'application/pdf',10,$3)", [project, doc(), manager])
    assert.equal((await tx.query('DELETE FROM public.documents RETURNING document_id')).rows.length, 1)
    await denied(tx, "INSERT INTO storage.objects(bucket_id,name) VALUES ('documents',$1)", [`${otherProject}/x.pdf`])
  })
  await db.query("INSERT INTO storage.objects(bucket_id,name) VALUES ('documents',$1)", [doc('b.pdf')])
  await db.query("INSERT INTO public.documents(project_id,file_name,storage_key,mime_type,size_bytes,uploaded_by) VALUES ($1,'b.pdf',$2,'application/pdf',10,$3)", [project, doc('b.pdf'), manager])
  await asUser(db, contractor, async tx => {
    assert.equal((await rows(tx, 'SELECT * FROM public.documents')).length, 1)
    assert.equal((await rows(tx, "SELECT * FROM storage.objects WHERE bucket_id='documents'")).length, 1)
    assert.equal((await tx.query('DELETE FROM public.documents RETURNING document_id')).rows.length, 0)
    await denied(tx, "INSERT INTO storage.objects(bucket_id,name) VALUES ('documents',$1)", [doc('c.pdf')])
  })
  await asUser(db, outsider, async tx => assert.equal((await rows(tx, 'SELECT * FROM public.documents')).length, 0))
})

test('reports bucket is limited to Project Managers and Admins of the project', async () => {
  await asUser(db, manager, tx => tx.query("INSERT INTO storage.objects(bucket_id,name) VALUES ('reports',$1)", [`${project}/20261120-120000_${id(900)}.pdf`]))
  await asUser(db, contractor, tx => denied(tx, "INSERT INTO storage.objects(bucket_id,name) VALUES ('reports',$1)", [`${project}/x.pdf`]))
  await asUser(db, outsider, tx => denied(tx, "INSERT INTO storage.objects(bucket_id,name) VALUES ('reports',$1)", [`${project}/x.pdf`]))
})

test('assignment, status changes and comments notify the other party, never the actor', async () => {
  await asUser(db, manager, async tx => {
    await tx.query('UPDATE public.tickets SET assignee_id=$1 WHERE ticket_id=$2', [contractor, ticket])
    await tx.query("UPDATE public.tickets SET status='In Progress' WHERE ticket_id=$1", [ticket])
    await tx.query("INSERT INTO public.comments(ticket_id,author_id,body) VALUES ($1,$2,'Please check')", [ticket, manager])
    assert.equal((await rows(tx, 'SELECT * FROM public.notifications')).length, 0)
    await tx.exec('RESET ROLE')
    const forContractor = await rows(tx, 'SELECT kind, message FROM public.notifications WHERE user_id=$1 ORDER BY created_at', [contractor])
    assert.deepEqual(forContractor.map(item => item.kind).sort(), ['comment_added', 'status_changed', 'ticket_assigned'])
    assert.ok(forContractor.some(item => item.message === '“Door” changed from Open to In Progress'))
  })
})

test('users see and mark only their own notifications; they cannot create any', async () => {
  await db.query('UPDATE public.tickets SET assignee_id=$1 WHERE ticket_id=$2', [contractor, ticket])
  await db.query("INSERT INTO public.notifications(user_id,kind,message) VALUES ($1,'ticket_assigned','x'),($2,'ticket_assigned','y')", [contractor, peer])
  await asUser(db, contractor, async tx => {
    // the owner-run assignment above also notified the contractor
    assert.equal((await rows(tx, 'SELECT * FROM public.notifications')).length, 2)
    assert.equal((await tx.query('UPDATE public.notifications SET read_at=now() RETURNING notification_id')).rows.length, 2)
    await denied(tx, "UPDATE public.notifications SET message='hacked'")
    await denied(tx, "INSERT INTO public.notifications(user_id,kind,message) VALUES ($1,'ticket_assigned','spam')", [peer])
  })
  assert.equal((await inbox(peer)).length, 1)
})

test('approving a Pending account sends "account approved"; role changes between approved roles do not', async () => {
  await asUser(db, admin, async tx => {
    await tx.query("UPDATE public.users SET role_id=(SELECT role_id FROM public.roles WHERE name='Contractor') WHERE user_id=$1", [newcomer])
    await tx.query("UPDATE public.users SET role_id=(SELECT role_id FROM public.roles WHERE name='Project Manager') WHERE user_id=$1", [peer])
    await tx.exec('RESET ROLE')
    assert.deepEqual((await rows(tx, 'SELECT kind, message FROM public.notifications WHERE user_id=$1', [newcomer])),
      [{ kind: 'account_approved', message: 'Your account was approved as Contractor. Welcome to SiteSync.' }])
    assert.equal((await rows(tx, "SELECT * FROM public.notifications WHERE user_id=$1 AND kind='account_approved'", [peer])).length, 0)
  })
})
