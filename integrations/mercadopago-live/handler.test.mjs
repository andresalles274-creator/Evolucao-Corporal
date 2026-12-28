import test from 'node:test';import assert from 'node:assert/strict';
const prod='https://gfwdfskjoiyfrbqntkou.supabase.co',origin='https://andresalles274-creator.github.io',uid='11111111-1111-4111-8111-111111111111',coach='22222222-2222-4222-8222-222222222222',ref='33333333-3333-4333-8333-333333333333',ver='44444444-4444-4444-8444-444444444444';
let handler;globalThis.Deno={env:{get:k=>({SUPABASE_URL:prod,SUPABASE_SERVICE_ROLE_KEY:'fake-service',MP_LIVE_ACCESS_TOKEN:'APP_USR-fake'}[k])},serve:f=>handler=f};
await import('./index.ts');
let enabled=false,actor=uid,reserved=false,providerPosts=0,dbWrites=0;
const reply=x=>new Response(JSON.stringify(x),{status:200});
globalThis.fetch=async (raw,opts={})=>{
 const u=new URL(raw),path=u.pathname;
 if(path==='/rest/v1/mp_live_control')return reply([{enabled,seller_id:'123',scheduler_hash:'x'}]);
 if(path==='/auth/v1/user')return reply({id:actor,email:'a@example.com',email_confirmed_at:'2026-12-01'});
 if(path==='/rest/v1/coach_users')return reply(actor===coach?[{user_id:coach}]:[]);
 if(path==='/rest/v1/mp_live_subscriptions'&&opts.method==='GET')return reply(u.searchParams.has('id')?[{id:ref,user_id:uid,amount:129.9,billing_day:28}]:[]);
 if(path==='/rest/v1/rpc/mp_live_reserve'){if(reserved)return reply(null);reserved=true;dbWrites++;return reply(ref);}
 if(path==='/users/me')return reply({id:123,email:'owner@example.com',country_id:'BR'});
 if(path==='/preapproval'&&opts.method==='POST'){providerPosts++;return reply({id:'fake-provider',external_reference:ref,collector_id:123,status:'pending',init_point:'https://www.mercadopago.com.br/subscriptions/checkout?preapproval_id=fake-provider'});}
 if(path==='/rest/v1/mp_live_subscriptions'&&opts.method==='PATCH'){dbWrites++;return reply([]);}
 throw Error('unexpected '+path);
};
const call=(body,orig=origin,auth='Bearer fake')=>handler(new Request(prod+'/functions/v1/mercadopago-subscriptions',{method:'POST',headers:{origin:orig,Authorization:auth,'Content-Type':'application/json'},body:JSON.stringify(body)}));
test('rejects origin, unauthenticated, disabled and coach creation; voluntary enrollment reserves once',async()=>{
 const body={action:'create',consent:true,version:ver,amount:129.9};
 assert.equal((await call(body,'https://evil.example')).status,403);
 assert.equal((await call(body,origin,'')).status,401);
 assert.equal((await call(body)).status,403);assert.equal(providerPosts,0);
 enabled=true;actor=coach;assert.equal((await call({...body,targetStudent:uid})).status,403);assert.equal(providerPosts,0);
 actor=uid;assert.equal((await call({...body,consent:false})).status,403);assert.equal(providerPosts,0);
 const r=await call(body);assert.equal(r.status,200);assert.match((await r.json()).checkout,/fake-provider/);assert.equal(providerPosts,1);
 assert.equal((await call(body)).status,409);assert.equal(providerPosts,1);assert.equal(dbWrites,2);
});
