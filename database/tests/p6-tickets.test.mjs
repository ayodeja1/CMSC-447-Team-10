import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { addUser, asUser, denied, freshDb, id, rows } from './helpers.mjs'

let db
const manager = id(2), contractor = id(3), peer = id(4), outsider = id(5), pm2 = id(6)
const project = id(101), otherProject = id(102), drawing = id(201), revision = id(301), ticket = id(401)
const newTicket = (tx, extra = '', params = []) => tx.query(
  `INSERT INTO public.tickets(revision_id,page_no,x_norm,y_norm,title,description,creator_id,status${extra ? ',' + extra.split('=')[0] : ''}) VALUES ($1,1,0.5,0.5,'T','D',$2,'Open'${extra ? ',$3' : ''}) RETURNING ticket_id`,
  [revision, manager, ...params])

before(async () => {
  db = await freshDb('20261126_p6')
  for (const [uid, role] of [[manager, 'Project Manager'], [contractor, 'Contractor'], [peer, 'Contractor'], [outsider, 'Contractor'], [pm2, 'Project Manager']]) await addUser(db, uid, role)
  await db.query("INSERT INTO public.projects(project_id,name) VALUES ($1,'A'),($2,'B')", [project, otherProject])
  for (const uid of [manager, contractor, peer, pm2]) await db.query('INSERT INTO public.project_memberships VALUES ($1,$2)', [project, uid])
  await db.query('INSERT INTO public.project_memberships VALUES ($1,$2)', [otherProject, outsider])
  await db.query("INSERT INTO public.drawings(drawing_id,project_id,title) VALUES ($1,$2,'L1')", [drawing, project])
  await db.query("INSERT INTO public.drawing_revisions(revision_id,drawing_id,revision_no,storage_key,mime_type,page_count,size_bytes) VALUES ($1,$2,1,'k','application/pdf',1,10)", [revision, drawing])
  await db.query("INSERT INTO public.tickets(ticket_id,revision_id,page_no,x_norm,y_norm,title,description,creator_id,assignee_id) VALUES ($1,$2,1,0.2,0.2,'Door','Hinge',$3,$4)", [ticket, revision, manager, contractor])
})
after(async () => { await db?.close() })

test('managers create tickets assigned to project Contractors with due dates (BR-07)', () => asUser(db, manager, async tx => {
  const [created] = (await newTicket(tx, 'assignee_id', [contractor])).rows
  const [activity] = await rows(tx, 'SELECT * FROM public.ticket_activity WHERE ticket_id=$1', [created.ticket_id])
  assert.equal(activity.new_status, 'Open'); assert.equal(activity.old_status, null); assert.equal(activity.actor_id, manager)
  await newTicket(tx, 'due_date', ['2026-12-01'])
  await denied(tx, "INSERT INTO public.tickets(revision_id,page_no,x_norm,y_norm,title,description,creator_id,status,assignee_id) VALUES ($1,1,0.5,0.5,'T','D',$2,'Open',$3)", [revision, manager, outsider])
  await denied(tx, "INSERT INTO public.tickets(revision_id,page_no,x_norm,y_norm,title,description,creator_id,status,assignee_id) VALUES ($1,1,0.5,0.5,'T','D',$2,'Open',$3)", [revision, manager, pm2])
}))

test('managers reassign and reschedule; contractors cannot change assignment or due date', async () => {
  await asUser(db, manager, async tx => {
    await tx.query("UPDATE public.tickets SET assignee_id=$1, due_date='2026-11-30' WHERE ticket_id=$2", [peer, ticket])
    assert.equal((await rows(tx, 'SELECT assignee_id FROM public.tickets WHERE ticket_id=$1', [ticket]))[0].assignee_id, peer)
    await denied(tx, 'UPDATE public.tickets SET assignee_id=$1 WHERE ticket_id=$2', [outsider, ticket])
    await denied(tx, 'UPDATE public.tickets SET x_norm=0.9 WHERE ticket_id=$1', [ticket])
  })
  await asUser(db, contractor, async tx => {
    await denied(tx, "UPDATE public.tickets SET due_date='2027-01-01' WHERE ticket_id=$1", [ticket])
    await denied(tx, 'UPDATE public.tickets SET assignee_id=$1 WHERE ticket_id=$2', [peer, ticket])
    await tx.query("UPDATE public.tickets SET status='In Progress' WHERE ticket_id=$1", [ticket])
    const history = await rows(tx, 'SELECT old_status,new_status,actor_id FROM public.ticket_activity WHERE ticket_id=$1 ORDER BY occurred_at, old_status NULLS FIRST', [ticket])
    assert.deepEqual(history, [{ old_status: null, new_status: 'Open', actor_id: manager }, { old_status: 'Open', new_status: 'In Progress', actor_id: contractor }])
    await denied(tx, "INSERT INTO public.ticket_activity(ticket_id,actor_id,new_status) VALUES ($1,$2,'Complete')", [ticket, contractor])
  })
  await asUser(db, peer, async tx => assert.equal((await rows(tx, 'SELECT * FROM public.ticket_activity')).length, 0))
})

test('managers see project members and role names for assignment; contractors do not', async () => {
  await asUser(db, manager, async tx => {
    assert.equal((await rows(tx, 'SELECT * FROM public.project_memberships WHERE project_id=$1', [project])).length, 4)
    assert.ok((await rows(tx, 'SELECT name FROM public.roles')).some(role => role.name === 'Contractor'))
  })
  await asUser(db, contractor, async tx => {
    assert.equal((await rows(tx, 'SELECT * FROM public.project_memberships')).length, 1)
    assert.deepEqual((await rows(tx, 'SELECT name FROM public.roles')).map(role => role.name), ['Contractor'])
  })
})

test('assigned contractors and managers attach media after storing the file; others cannot', async () => {
  const path = `${project}/${ticket}/${id(901)}.jpg`, thumb = `${project}/${ticket}/${id(901)}_thumb.jpg`
  const insertMedia = (tx, uid, key = path, thumbnail = null) => tx.query(
    "INSERT INTO public.media(ticket_id,uploaded_by,storage_key,thumbnail_key,media_type,mime_type,file_name,size_bytes) VALUES ($1,$2,$3,$4,'Photo','image/jpeg','door.jpg',1000) RETURNING media_id", [ticket, uid, key, thumbnail])
  await asUser(db, contractor, async tx => {
    await denied(tx, "INSERT INTO public.media(ticket_id,uploaded_by,storage_key,media_type,mime_type,file_name,size_bytes) VALUES ($1,$2,$3,'Photo','image/jpeg','d.jpg',1)", [ticket, contractor, path])
    await tx.query("INSERT INTO storage.objects(bucket_id,name) VALUES ('media',$1),('media',$2)", [path, thumb])
    assert.equal((await insertMedia(tx, contractor, path, thumb)).rows.length, 1)
    await denied(tx, "INSERT INTO public.media(ticket_id,uploaded_by,storage_key,media_type,mime_type,file_name,size_bytes) VALUES ($1,$2,$3,'Photo','image/jpeg','d.jpg',20000000)", [ticket, contractor, path + 'x'])
  })
  await asUser(db, peer, async tx => {
    await denied(tx, "INSERT INTO storage.objects(bucket_id,name) VALUES ('media',$1)", [`${project}/${ticket}/x.jpg`])
  })
  await asUser(db, outsider, tx => denied(tx, "INSERT INTO storage.objects(bucket_id,name) VALUES ('media',$1)", [`${otherProject}/${ticket}/x.jpg`]))
  await db.query("INSERT INTO storage.objects(bucket_id,name) VALUES ('media',$1)", [path])
  await db.query("INSERT INTO public.media(ticket_id,uploaded_by,storage_key,media_type,mime_type,file_name,size_bytes) VALUES ($1,$2,$3,'Photo','image/jpeg','door.jpg',1000)", [ticket, contractor, path])
  await asUser(db, manager, async tx => {
    assert.equal((await rows(tx, 'SELECT * FROM public.media')).length, 1)
    assert.equal((await rows(tx, "SELECT name FROM storage.objects WHERE bucket_id='media'")).length, 1)
    assert.equal((await tx.query("DELETE FROM storage.objects WHERE bucket_id='media' RETURNING name")).rows.length, 0)
  })
  await asUser(db, peer, async tx => assert.equal((await rows(tx, 'SELECT * FROM public.media')).length, 0))
})
