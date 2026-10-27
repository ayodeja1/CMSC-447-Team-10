// Opt-in live test against the isolated f530... fixtures only.
// Credentials enter via environment, remain in memory and are never logged.
// Owner role/membership/archive changes happen separately through reviewed SQL.
import 'dotenv/config'
import assert from 'node:assert/strict'
import { createInterface } from 'node:readline'
import { createClient } from '@supabase/supabase-js'
const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_PUBLISHABLE_KEY
assert.equal(url, 'https://bmmcloduecjueogrifak.supabase.co', 'Expected the approved SiteSync test project')
assert.ok(key?.startsWith('sb_publishable_'))
const email = process.env.SCRUM53_TEST_EMAIL
let password = process.env.SCRUM53_TEST_PASSWORD
delete process.env.SCRUM53_TEST_EMAIL; delete process.env.SCRUM53_TEST_PASSWORD
assert.ok(email && password, 'Supply test credentials through environment only')
const client = createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}})
const login = await client.auth.signInWithPassword({email,password})
password = undefined
if (login.error || !login.data.session) throw new Error('Test-account sign-in failed')
const token = login.data.session.access_token, actor = login.data.user.id
const revision='f5300000-0000-4000-8000-000000000301', foreignRevision='f5300000-0000-4000-8000-000000000302'
const assigned='f5300000-0000-4000-8000-000000000401', unassigned='f5300000-0000-4000-8000-000000000402', foreign='f5300000-0000-4000-8000-000000000403'
const controlConfirmed = process.env.SCRUM53_CONTROL_FIXTURE_CONFIRMED === 'true'
let created, checks=0
async function api(path,{method='GET',body,status=200}={}) {
 const r=await fetch('http://127.0.0.1:3001/api'+path,{method,headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)})
 assert.ok((Array.isArray(status)?status:[status]).includes(r.status),'API '+method+' '+path+' returned '+r.status)
 checks++;return await r.json()
}
async function rest(table,query,{method='GET',body,status=200}={}) {
 const r=await fetch(url+'/rest/v1/'+table+'?'+query,{method,headers:{apikey:key,Authorization:'Bearer '+token,Prefer:'return=representation',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)})
 assert.ok(
  (Array.isArray(status)?status:[status]).includes(r.status),
  'REST '+method+' '+table+'?'+query+' ['+Object.keys(body??{}).join(',')+'] returned '+r.status,
 )
 checks++; return r.json()
}
const newTicket={revision_id:revision,page_no:1,x_norm:0.55,y_norm:0.6,title:'TEST - live manager API creation',description:'Disposable isolated live authorization verification.'}
async function scope(role) {
 const session=await api('/session');assert.equal(session.user.id,actor);assert.equal(session.revisions.length,1);assert.equal(session.revisions[0].id,revision);assert.equal(session.revisions[0].role,role)
 assert.deepEqual(await rest('tickets','select=ticket_id&ticket_id=eq.'+foreign),[])
 await api('/tickets/'+foreign,{status:404});await api('/revisions/'+foreignRevision+'/tickets',{status:403})
 await rest('comments','select=comment_id',{method:'POST',body:{ticket_id:foreign,author_id:actor,body:'This forbidden comment must not persist'},status:403})
}
async function contractor() {
 await scope('contractor')
 const list=await api('/revisions/'+revision+'/tickets');assert.deepEqual(list.tickets.map(x=>x.id),[assigned])
 assert.deepEqual(await rest('tickets','select=ticket_id&ticket_id=eq.'+unassigned),[])
 await api('/tickets/'+unassigned,{status:404})
 await api('/tickets',{method:'POST',body:newTicket,status:403})
 await api('/tickets/'+assigned,{method:'PATCH',body:{title:'Forbidden edit'},status:403})
 await api('/tickets/'+assigned,{method:'PATCH',body:{status:'closed'},status:403})
 await rest('tickets','ticket_id=eq.'+assigned,{method:'PATCH',body:{title:'Forbidden direct edit'},status:403})
 await rest('tickets','ticket_id=eq.'+assigned,{method:'PATCH',body:{status:'Complete'},status:403})
 await rest('tickets','ticket_id=eq.'+assigned,{method:'PATCH',body:{assignee_id:null},status:403})
 const saved=await api('/tickets/'+assigned,{method:'PATCH',body:{status:'in_progress'}});assert.equal(saved.ticket.status,'in_progress')
 await api('/tickets/'+assigned+'/comments',{method:'POST',body:{text:'SCRUM-53 live API verification: assigned Contractor comment'},status:201})
 const persisted=await api('/tickets/'+assigned);assert.ok(persisted.ticket.comments.some(x=>x.text==='SCRUM-53 live API verification: assigned Contractor comment' && x.author_id===actor && x.author_label))
}
async function manager() {
 await scope('project_manager')
 const list=await api('/revisions/'+revision+'/tickets');assert.ok(list.tickets.some(x=>x.id===unassigned))
 const result=await api('/tickets',{method:'POST',body:newTicket,status:201});created=result.ticket.id;assert.equal(result.ticket.creator_id,actor)
 assert.ok(created && created!==assigned && result.ticket.page_no===1)
 await api('/tickets',{method:'POST',body:{...newTicket,creator_id:actor},status:400})
 await rest('tickets','select=ticket_id',{method:'POST',body:{...newTicket,creator_id:'00000000-0000-4000-8000-000000009999',status:'Open'},status:403})
 await rest('tickets','ticket_id=eq.'+assigned,{method:'PATCH',body:{x_norm:0.9},status:403})
 await rest('tickets','ticket_id=eq.'+assigned,{method:'PATCH',body:{assignee_id:null},status:403})
 const edited=await api('/tickets/'+created,{method:'PATCH',body:{title:'TEST - manager edited live ticket'}});assert.equal(edited.ticket.title,'TEST - manager edited live ticket')
 const completed=await api('/tickets/'+assigned,{method:'PATCH',body:{status:'closed'}});assert.equal(completed.ticket.status,'closed')
 const raw=await rest('tickets','select=status&ticket_id=eq.'+assigned);assert.equal(raw[0].status,'Complete')
}
async function admin() {
 await scope('admin')
 assert.ok(created,'Run manager phase first')
 const reopened=await api('/tickets/'+assigned,{method:'PATCH',body:{status:'open'}});assert.equal(reopened.ticket.status,'open')
 const edited=await api('/tickets/'+created,{method:'PATCH',body:{description:'TEST - Admin edit persisted through real RLS'}});assert.match(edited.ticket.description,/Admin edit/)
 await api('/tickets/'+created+'/comments',{method:'POST',body:{text:'SCRUM-53 live API verification: Admin comment'},status:201})
 await api('/tickets/'+created,{method:'PATCH',body:{status:'closed'}})
 await api('/tickets/'+created,{method:'PATCH',body:{status:'open'}})
}
async function restored() {
 await scope('contractor')
 const list=await api('/revisions/'+revision+'/tickets');assert.deepEqual(list.tickets.map(x=>x.id),[assigned])
 if(created) await api('/tickets/'+created,{status:404})
 await api('/tickets/'+assigned,{method:'PATCH',body:{title:'Revoked manager action'},status:403})
 await api('/tickets',{method:'POST',body:newTicket,status:403})
}
async function revoked() {
 const session=await api('/session');assert.equal(session.revisions.length,0)
 await api('/tickets/'+assigned,{status:404})
 assert.deepEqual(await rest('tickets','select=ticket_id&ticket_id=eq.'+assigned),[])
}
async function archived() {
 const list=await api('/revisions/'+revision+'/tickets');assert.ok(list.tickets.some(x=>x.id===assigned))
 await api('/tickets/'+assigned,{method:'PATCH',body:{status:'in_progress'},status:[403,409]})
 await api('/tickets/'+assigned+'/comments',{method:'POST',body:{text:'Forbidden archived comment'},status:403})
 const direct=await rest('tickets','ticket_id=eq.'+assigned,{method:'PATCH',body:{status:'Review'}});assert.deepEqual(direct,[])
}
const phases={contractor,manager,admin,restored,revoked,archived}
console.log('SIGNED_IN: test session created; no credentials or tokens are logged.')
if (!controlConfirmed) console.log('Unshared control existence is not owner-verified: foreign-ID denials do not prove existing cross-project isolation.')
const lines=createInterface({input:process.stdin,terminal:false})
try {
 for await(const line of lines) {
  const phase=line.trim();if(phase==='quit')break
  if(!phases[phase]){console.log('Expected contractor/manager/admin/restored/revoked/archived/quit');continue}
  const before=checks
  try {await phases[phase]();console.log(JSON.stringify({phase,passed:true,httpChecks:checks-before,totalHttpChecks:checks,crossProjectFixtureVerified:controlConfirmed}))}
  catch(error){console.log(JSON.stringify({phase,passed:false,message:String(error.message).slice(0,240)}));process.exitCode=1;break}
 }
}finally{
 await client.auth.signOut({scope:'local'});console.log('Test API session signed out. Owner must restore Contractor and sole test membership if a phase failed.')
 lines.close()
}
