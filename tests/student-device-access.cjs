const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const source=readFileSync('supabase/functions/student-device-access/index.ts','utf8');
const code=stripTypeScriptTypes(source.slice(source.indexOf('const allowedOrigin'),source.indexOf("const url=Deno.env"))).replaceAll('export async function','async function');
const context={URL,Response,Request,TextEncoder,Uint8Array,Date,crypto};runInNewContext(code+';this.handle=handleDeviceAccess;',context);
const uid='00000000-0000-4000-8000-000000000011',rid='00000000-0000-4000-8000-000000000022';
function mock(options={}){
 const events=[];let state=options.status||'pending';
 const request={id:rid,email:'qa@example.invalid',user_id:uid,approval_code:'ABCD1234',expires_at:new Date(Date.now()+60000).toISOString(),payload:options.newUser?{full_name:'QA Student'}:null};
 const admin={events,auth:{getUser:async()=>({data:{user:options.invalidAuth?null:{id:'coach'}}}),admin:{generateLink:async()=>{events.push('generate');return {data:{user:{id:options.wrongUser?'other':uid},properties:{hashed_token:'private-token'}}}},createUser:async()=>{events.push('create');return {data:{user:{id:uid}}}}}},
  async rpc(name,args){events.push(name);if(name==='request_student_device')return {data:{id:rid,code:'ABCD1234',status:'pending'}};if(name==='student_device_account')return {data:options.newUser?null:uid};if(name==='approve_student_device')return {data:true};throw Error(name);},
  from(table){let mutation=null;const filters={};return {select(){return this},eq(k,v){filters[k]=v;return this},update(p){mutation=p;return this},async maybeSingle(){
   if(table==='profiles')return options.dbError?{error:{message:'offline'}}:{data:{is_active:!options.inactive}};
   if(table==='student_access_controls')return {data:{is_suspended:!!options.suspended}};
   if(table==='coach_users'&&options.coachPermissionError)return {error:{message:'permission denied for table coach_users'}};
   if(table==='coach_users')return {data:filters.user_id==='coach'&&!options.notCoach?{user_id:'coach'}:null};
   if(table==='student_device_requests'){
    if(mutation){if(filters.status&&state!==filters.status)return {data:null};state=mutation.status;events.push(state);return {data:{id:rid}};}
    return {data:options.missing?null:{...request,status:state}};
   }
   throw Error(table);
  }}}};
 const verifier={
  auth:{
   verifyOtp:async()=>{
    events.push('verify');
    return {data:{user:{id:uid},session:{access_token:'session-access-test',refresh_token:'session-refresh-test'}}};
   }
  }
 };
 return {admin,verifier};
}
const secret='a'.repeat(64);
async function call(m,body,auth=false){const res=await context.handle(new Request('https://example.invalid',{method:'POST',body:JSON.stringify(body),headers:auth?{Authorization:'Bearer test'}:{}}),m.admin,'test-salt',m.verifier);return {status:res.status,body:await res.json()};}
(async()=>{
 assert.equal((await call(mock(),{action:'request',secret:'bad'})).status,400);
 let m=mock();assert.equal((await call(m,{action:'request',secret,email:'qa@example.invalid'})).body.status,'pending');assert(!m.admin.events.includes('create'));
 m=mock();assert.equal((await call(m,{action:'status',secret})).body.status,'pending');assert(!m.admin.events.includes('generate'));
 m=mock({status:'denied'});assert.equal((await call(m,{action:'status',secret})).body.status,'denied');assert(!m.admin.events.includes('generate'));
 for(const options of [{suspended:true},{inactive:true},{dbError:true}]){m=mock({...options,status:'approved'});const r=await call(m,{action:'status',secret});assert.notEqual(r.body.status,'ready');assert(!m.admin.events.includes('generate'));}
 m=mock({status:'approved',wrongUser:true});assert.equal((await call(m,{action:'status',secret})).status,503);assert(!m.admin.events.includes('verify'));
 m=mock({status:'approved'});const ready=await call(m,{action:'status',secret});assert.equal(ready.body.status,'ready');assert.equal(ready.body.session.refresh_token,'session-refresh-test');assert.deepEqual(m.admin.events,['issuing','generate','verify','consumed']);assert.equal((await call(m,{action:'status',secret})).body.status,'consumed');
 m=mock();assert.equal((await call(m,{action:'approve',id:rid,code:'ABCD1234'})).status,401);assert.equal(m.admin.events.length,0);
 m=mock({coachPermissionError:true});assert.equal((await call(m,{action:'approve',id:rid,code:'ABCD1234'},true)).status,503);assert(!m.admin.events.includes('create'));
 m=mock({notCoach:true});assert.equal((await call(m,{action:'approve',id:rid,code:'ABCD1234'},true)).status,403);assert(!m.admin.events.includes('create'));
 m=mock();assert.equal((await call(m,{action:'approve',id:rid,code:'WRONG'},true)).status,400);assert(!m.admin.events.includes('approve_student_device'));
 m=mock();assert.equal((await call(m,{action:'approve',id:rid,code:'ABCD1234'},true)).status,200);assert(!m.admin.events.includes('create'));assert(m.admin.events.includes('approve_student_device'));
 m=mock({newUser:true});assert.equal((await call(m,{action:'approve',id:rid,code:'ABCD1234'},true)).status,200);assert(m.admin.events.includes('create'));assert(m.admin.events.includes('approve_student_device'));
 m=mock();assert.equal((await call(m,{action:'deny',id:rid},true)).status,200);assert(m.admin.events.includes('denied'));assert(!m.admin.events.includes('create'));
 // Frontend stores a random device secret, restores pending requests, and saves approved sessions.
 const helper=readFileSync('device-access.js','utf8').replace('export function','function');const saved=new Map(),requests=[];let answer={code:'ABCD1234',status:'pending'};
 const h={crypto,Uint8Array,navigator:{userAgent:'QA browser'},fetch:async(url,args)=>{requests.push(JSON.parse(args.body));return {ok:true,json:async()=>answer}}};runInNewContext(helper+';this.create=createDeviceAccess;',h);
 const storage={getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)};let sessionSaved=false;
 const client=h.create({db:{auth:{getSession:async()=>({data:{session:null}}),setSession:async s=>{sessionSaved=true;assert.equal(s.refresh_token,'refresh');return {}}}},url:'https://example.invalid',key:'public',storage});
 await client.request(' QA@EXAMPLE.INVALID ');assert.equal(client.pending().email,'qa@example.invalid');assert.match(client.pending().secret,/^[0-9a-f]{64}$/);assert.equal(requests[0].action,'request');
 await client.check();assert.equal(sessionSaved,false);assert(client.pending());
 answer={status:'ready',session:{access_token:'access',refresh_token:'refresh'}};await client.check();assert(sessionSaved);assert.equal(client.pending(),null);
 // An already connected student loses the UI and cached data when the coach denies access.
 const app=readFileSync('app.js','utf8');
 const accessCode=app.slice(app.indexOf('let studentAccessRefreshBusy=false;'),app.indexOf('document.addEventListener("visibilitychange",()=>{if(!document.hidden)refreshStudentAccess()})'));
 async function refreshCase({blocked=false,offline=false,initiallyBlocked=false}={}){
  let renders=0,hydrates=0;
  const ctx={user:{id:uid},isCoach:false,recoveryMode:false,document:{hidden:false,querySelectorAll:()=>[]},supabase:{from(table){return {select(){return this},eq(){return this},maybeSingle:async()=>offline?{error:{message:'offline'}}:{data:table==='profiles'?{is_active:true}:{is_suspended:blocked,payment_notice_enabled:false}}}}},accountInactive:initiallyBlocked,accountSuspended:initiallyBlocked,accessStatusUnknown:false,paymentNoticeEnabled:false,paymentNoticeDismissed:false,data:{measurements:[{private:'data'}],training_plans:[{id:'plan'}]},render(){renders++},hydrate:async()=>{hydrates++}};
  runInNewContext(accessCode+';this.refresh=refreshStudentAccess;',ctx);await ctx.refresh();return {ctx,renders,hydrates};
 }
 let blocked=await refreshCase({blocked:true});assert.equal(blocked.ctx.accountInactive,true);assert.equal(blocked.ctx.data.measurements.length,0);assert.equal(blocked.renders,1);
 let offline=await refreshCase({offline:true});assert.equal(offline.ctx.accessStatusUnknown,true);assert.equal(offline.renders,1);
 let resumed=await refreshCase({initiallyBlocked:true});assert.equal(resumed.ctx.accountInactive,false);assert.equal(resumed.hydrates,1);
 const registration=readFileSync('student-registration.js','utf8');assert(!registration.includes('type="password"'));assert(!registration.includes('signUp('));assert(registration.includes('deviceAccess.request(email,p)'));
 console.log('Device approval passed: no automatic grant by email, coach-only decisions, code check, existing/new accounts, denied/inactive/error fail closed, one-use session claim, no replay, persistent device session, registration without passwords.');
})().catch(e=>{console.error(e);process.exitCode=1});
