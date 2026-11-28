const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const {stripTypeScriptTypes}=require('node:module');
const source=readFileSync('supabase/functions/student-access-link/index.ts','utf8');
const code=stripTypeScriptTypes(source.slice(source.indexOf('const appUrl'),source.indexOf('const admin = createClient')).replace('export async function','async function'));
const ctx={URL,Response};runInNewContext(code+';this.handle=handleAccessLink;',ctx);
const student='1fb54e94-8bf7-4146-93ed-602a93d6f245';
function mock(opts={}){
 let generated=0;
 return {
  get generated(){return generated},
  auth:{
   getUser:async()=>({data:{user:opts.invalid?null:{id:'coach'}}}),
   admin:{
    getUserById:async()=>({data:{user:{id:student,email:'test@example.com'}}}),
    generateLink:async()=>{generated++;return {data:{user:{id:opts.wrongUser?'other':student},properties:{hashed_token:'private-test-token'}}};}
   }
  },
  from(table){
   let id;
   return {
    select(){return this},eq(k,v){id=v;return this},
    async maybeSingle(){
     if(opts.dbError&&table==='student_access_controls')return {error:{message:'offline'}};
     return {data:table==='coach_users'?(id==='coach'&&!opts.notCoach?{user_id:id}:null):table==='profiles'?{user_id:student,is_active:!opts.inactive}:{is_suspended:!!opts.suspended}};
    }
   };
  }
 };
}
async function call(admin,body={student_id:student},authorized=true){return ctx.handle(new Request('https://example.com',{method:'POST',headers:authorized?{Authorization:'Bearer test-token'}:{},body:JSON.stringify(body)}),admin)}
(async()=>{
 for(const [opts,status] of [[{invalid:true},401],[{notCoach:true},403],[{inactive:true},403],[{suspended:true},403],[{dbError:true},500]]){const admin=mock(opts);assert.equal((await call(admin)).status,status);assert.equal(admin.generated,0);}
 const admin=mock();assert.equal((await call(admin,{},false)).status,401);assert.equal((await call(admin,{student_id:'invalid'})).status,400);assert.equal(admin.generated,0);
 assert.equal((await call(mock({wrongUser:true}))).status,500);
 const response=await call(admin);assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'no-store');const link=new URL((await response.json()).url);assert.equal(link.origin,'https://andresalles274-creator.github.io');assert.equal(link.search,'');assert.equal(link.hash,'#student_access=private-test-token');assert.equal(admin.generated,1);
 const app=readFileSync('app.js','utf8');
 const init=app.slice(app.indexOf('async function init(){'),app.indexOf('async function hydrate(){'));
 async function open({hash='#student_access=test-token',existing=null,reject=false,accept=true}={}){
  const calls=[],history=[],messages=[];const auth={getSession:async()=>({data:{session:existing}}),verifyOtp:async input=>{calls.push(input);return reject?{error:{message:'expired'}}:{data:{session:{user:{id:student}}}}},onAuthStateChange(){}};
  const c={supabase:{auth},URLSearchParams,location:{hash,pathname:'/Evolucao-Corporal/',search:''},history:{replaceState(...a){history.push(a)}},$:()=>({innerHTML:''}),loading:()=>'',hydrate:async()=>{},render(){},recoveryMode:false,confirm:()=>accept,toast:m=>messages.push(m),console,fatalScreen:m=>{throw Error(m)}};
  runInNewContext(init+';this.run=init;',c);await c.run();return {calls,history,messages,c};
 }
 const success=await open();assert.equal(success.calls[0].type,'magiclink');assert.equal(success.c.user.id,student);assert.equal(success.history[0][2],'/Evolucao-Corporal/');
 const failed=await open({reject:true});assert.equal(failed.c.user,null);assert.equal(failed.messages.length,1);
 const kept=await open({existing:{user:{id:'coach'}},accept:false});assert.equal(kept.calls.length,0);assert.equal(kept.c.user.id,'coach');
 const noLink=await open({hash:''});assert.equal(noLink.calls.length,0);
 console.log('Student access passed: coach authorization, blocked accounts, database failures, target identity, private one-use link, passwordless session, expired link and account-switch protection.');
})().catch(e=>{console.error(e);process.exitCode=1});
