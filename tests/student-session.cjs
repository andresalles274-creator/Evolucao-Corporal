const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');
const app=readFileSync('app.js','utf8');
const actions=app.slice(app.indexOf('function leaveStudentApp(){'),app.indexOf('function render(){'));
const storedSession={user:{id:'existing-student'}};
function make({coach=false,allow=true,offline=false,confirm=false}={}){
 const calls=[],button={disabled:false};
 const c={user:storedSession.user,isCoach:coach,studentSessionPaused:false,profile:{full_name:'Aluno existente'},accountInactive:false,
  $:()=>button,render:()=>calls.push('render'),toast:()=>calls.push('error'),confirm:()=>confirm,esc:String,
  hydrate:async()=>{calls.push('verify-coach');if(offline)throw Error('offline');c.accountInactive=!allow;},
  supabase:{auth:{signOut:async options=>{calls.push(options);return {}}}},deviceAccess:{clear:()=>calls.push('clear-device')}
 };
 runInNewContext(actions+';this.leave=leaveStudentApp;this.resume=resumeStudentApp;this.forget=forgetStudentDevice;',c);
 return {c,calls,button};
}
(async()=>{
 const saved=make();saved.c.leave();assert(saved.c.studentSessionPaused);assert.equal(saved.c.user.id,'existing-student');assert.deepEqual(saved.calls,['render']);
 await saved.c.resume();assert.equal(saved.c.studentSessionPaused,false);assert.deepEqual(saved.calls,['render','verify-coach','render']);
 const blocked=make({allow:false});blocked.c.leave();await blocked.c.resume();assert.equal(blocked.c.accountInactive,true);assert.equal(blocked.c.user.id,'existing-student');
 const offline=make({offline:true});offline.c.leave();await offline.c.resume();assert.equal(offline.c.studentSessionPaused,true);assert(offline.calls.includes('error'));assert.equal(offline.button.disabled,false);
 const cancel=make();await cancel.c.forget();assert.deepEqual(cancel.calls,[]);
 const forget=make({confirm:true});await forget.c.forget();assert.equal(forget.calls[0].scope,'local');assert.equal(forget.calls[1],'clear-device');
 const coach=make({coach:true,confirm:true});coach.c.leave();await coach.c.forget();assert.deepEqual(coach.calls,[]);
 // On reopening the app, the existing persisted account goes straight through
 // access verification, with no device request and no verification code.
 let renders=0,hydrates=0,verifications=0;
 const init=app.slice(app.indexOf('async function init(){'),app.indexOf('async function hydrate(){'));
 const c={supabase:{auth:{getSession:async()=>({data:{session:storedSession}}),onAuthStateChange(){},verifyOtp:async()=>{verifications++;throw Error('Unexpected device verification')}}},
  location:{hash:'',pathname:'/Evolucao-Corporal/',search:''},URLSearchParams,$:()=>({innerHTML:''}),loading:()=>'',hydrate:async()=>{hydrates++},render:()=>{renders++},recoveryMode:false,console,fatalScreen:message=>{throw Error(message)}};
 runInNewContext(init+';this.start=init;',c);await c.start();assert.equal(c.user.id,'existing-student');assert.equal(hydrates,1);assert.equal(renders,1);assert.equal(verifications,0);
 console.log('Student session passed: exit preserves authentication, reopen skips codes, resume checks coach permission, denied/offline stay blocked, disconnect requires confirmation and affects only this device.');
})().catch(e=>{console.error(e);process.exitCode=1});
