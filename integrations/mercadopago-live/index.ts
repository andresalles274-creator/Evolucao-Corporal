import { validId,uuid,cents,today,cycleDate,safeCheckout,verifiedSeller,monthlyRequest,normalizeInvoice } from "./core.mjs";
const env=(k:string)=>Deno.env.get(k)||"";
const url=env("SUPABASE_URL");
const origin="https://andresalles274-creator.github.io";
const back=origin+"/Evolucao-Corporal/";
const prod="https://gfwdfskjoiyfrbqntkou.supabase.co";
const json=(body:unknown,status=200,cors="")=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store","Access-Control-Allow-Origin":cors,"Vary":"Origin","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS"}});
const q=(x:unknown)=>encodeURIComponent(String(x));
const S="mp_live_subscriptions", I="mp_live_invoices", O="mp_live_offers", C="mp_live_control", W="mp_live_webhook_inbox";
async function db(path:string,method="GET",body?:unknown){
 const key=env("SUPABASE_SERVICE_ROLE_KEY");
 if(!key)throw Error("Configuração indisponível");
 const r=await fetch(url+"/rest/v1/"+path,{method,headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json",Prefer:"return=representation"},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
 if(!r.ok)throw Error("Banco "+r.status);const t=await r.text();return t?JSON.parse(t):null;
}
async function mp(path:string,method="GET",body?:unknown){
 const token=env("MP_LIVE_ACCESS_TOKEN");if(!token.startsWith("APP_USR-"))throw Error("Credencial indisponível");
 const r=await fetch("https://api.mercadopago.com"+path,{method,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error("Mercado Pago "+r.status);
 return r.json();
}
async function control(){return (await db(C+"?id=eq.true"))[0];}
async function verifySeller(c:any){if(!c||!verifiedSeller(await mp("/users/me"),c.seller_id))throw Error("Vendedor incompatível");}
async function auth(req:Request){
 const bearer=req.headers.get("Authorization")||"";
 if(!bearer.startsWith("Bearer "))return null;
 const r=await fetch(url+"/auth/v1/user",{headers:{apikey:env("SUPABASE_SERVICE_ROLE_KEY"),Authorization:bearer},signal:AbortSignal.timeout(8000)});
 if(!r.ok)return null; const u=await r.json();return u&&!u.is_anonymous&&uuid(u.id)?u:null;
}
async function isCoach(uid:string){return (await db("coach_users?select=user_id&user_id=eq."+q(uid))).length===1;}
async function current(uid:string){return (await db(S+"?user_id=eq."+q(uid)+"&status=neq.cancelled&limit=1"))[0];}
async function byProvider(id:string){return (await db(S+"?provider_id=eq."+q(id)+"&limit=1"))[0];}
async function refreshSubscription(s:any,c:any){
 if(!s.provider_id)return s;
 const p=await mp("/preapproval/"+q(s.provider_id));
 if(String(p.id)!==s.provider_id||p.external_reference!==s.id||String(p.collector_id)!==c.seller_id||!["pending","authorized","paused","cancelled"].includes(p.status))throw Error("Assinatura incompatível");
 const a=p.auto_recurring;
 if(!a||cents(a.transaction_amount)!==cents(s.amount)||a.currency_id!=="BRL"||Number(a.frequency)!==1||a.frequency_type!=="months")throw Error("Condições divergentes");
 const dt=new Date(p.last_modified);if(!Number.isFinite(dt.getTime()))throw Error("Data inválida");
 const payer=p.payer_id?String(p.payer_id):null;
 if(s.payer_id&&payer&&s.payer_id!==payer)throw Error("Pagador divergente");
 const rows=await db(S+"?id=eq."+q(s.id)+"&provider_updated_at=lte."+q(dt.toISOString()),"PATCH",{status:p.status,payer_id:payer||s.payer_id,provider_updated_at:dt.toISOString()});
 return rows[0]||(await db(S+"?id=eq."+q(s.id)))[0];
}
async function refreshInvoice(id:string,c:any,known?:any){
 const i=await mp("/authorized_payments/"+q(id));
 if(String(i.id)!==id||!validId(i.preapproval_id))throw Error("Fatura inválida");
 let s=known&&known.provider_id===i.preapproval_id?known:await byProvider(i.preapproval_id);
 if(!s)return false;
 if(!s.payer_id)s=await refreshSubscription(s,c);
 const p=i.payment?.id?await mp("/v1/payments/"+q(i.payment.id)):null;
 await db("rpc/mp_live_record_invoice","POST",{p:normalizeInvoice(i,p,s,c.seller_id)});
 return true;
}
async function reconcile(s:any,c:any){
 if(!s.provider_id){
  if(s.status!=="creating")return;
  // A lost POST response is never retried. Only an exact provider reference can recover it.
  const search=await mp("/preapproval/search?q="+q(s.id)+"&limit=50&offset=0");
  const matches=(search.results||[]).filter((p:any)=>p.external_reference===s.id&&String(p.collector_id)===c.seller_id&&validId(p.id));
  if(matches.length!==1){await db(S+"?id=eq."+q(s.id),"PATCH",{last_sync:new Date().toISOString()});return;}
  const p=matches[0];
  await db(S+"?id=eq."+q(s.id)+"&status=eq.creating","PATCH",{provider_id:p.id,status:"pending",checkout_url:p.init_point?safeCheckout(p.init_point):null});
  s=(await db(S+"?id=eq."+q(s.id)))[0];
  if(!s?.provider_id)return;
 }
 s=await refreshSubscription(s,c);
 // Expire unused authorizations; a pending link may otherwise be used in a later cycle.
 if(s.status==="pending"&&today()>s.first_cycle){
   const result=await mp("/preapproval/"+q(s.provider_id),"PUT",{status:"cancelled"});
   if(result.status!=="cancelled")throw Error("Cancelamento não confirmado");
   s=await refreshSubscription(s,c);
 }
 // Process all invoice pages; cap requests to protect the Edge Function.
 for(let offset=0;offset<120;offset+=12){
  const result=await mp("/authorized_payments/search?preapproval_id="+q(s.provider_id)+"&offset="+offset+"&limit=12");
  if(!Array.isArray(result.results))throw Error("Histórico inválido");
  for(const i of result.results){
   if(String(i.preapproval_id)!==s.provider_id||!validId(String(i.id)))throw Error("Fatura incompatível");
   // Recheck recent payments, pending payments and all previously unseen invoices.
   const existing=(await db(I+"?provider_invoice_id=eq."+q(i.id)+"&select=status,debit_date,provider_updated_at&limit=1"))[0];
   if(!existing||existing.status!=="paid"||existing.debit_date>=new Date(Date.now()-90*86400000).toISOString().slice(0,10))await refreshInvoice(String(i.id),c,s);
  }
  if(result.results.length<12||Number(result.paging?.total)<=offset+12)break;
  if(offset===108)throw Error("Histórico exige revisão");
 }
 await db(S+"?id=eq."+q(s.id),"PATCH",{last_sync:new Date().toISOString()});
}
async function handleEvent(e:any,c:any){
 if(e.resource_id.startsWith("ec-internal-test-"))return;
 if(e.topic==="subscription_preapproval"){
  let s=await byProvider(e.resource_id);
  if(!s){
   const p=await mp("/preapproval/"+q(e.resource_id));
   if(!uuid(p.external_reference)||String(p.collector_id)!==c.seller_id)return;
   s=(await db(S+"?id=eq."+q(p.external_reference)+"&status=eq.creating&limit=1"))[0];
   if(s&&String(p.id)===e.resource_id){await db(S+"?id=eq."+q(s.id)+"&status=eq.creating","PATCH",{provider_id:e.resource_id,status:"pending",checkout_url:p.init_point?safeCheckout(p.init_point):null});s=await byProvider(e.resource_id);}
  }
  if(s)await reconcile(s,c);return;
 }
 if(e.topic==="subscription_authorized_payment"){await refreshInvoice(e.resource_id,c);return;}
 if(e.topic==="payment"){
  const match=(await db(I+"?provider_payment_id=eq."+q(e.resource_id)+"&limit=1"))[0];
  if(match){await refreshInvoice(match.provider_invoice_id,c);return;}
  const result=await mp("/authorized_payments/search?payment_id="+q(e.resource_id)+"&limit=12&offset=0");
  for(const i of result.results||[]){if(String(i.payment?.id)===e.resource_id&&validId(String(i.id)))await refreshInvoice(String(i.id),c);}
 }
}
async function scheduled(req:Request,c:any){
 const tok=req.headers.get("x-mp-reconcile")||"";
 if(!/^[a-f0-9]{64}$/.test(tok)||!c)return json({},401);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(tok))),x=>x.toString(16).padStart(2,"0")).join("");
 if(hash!==c.scheduler_hash)return json({},401);
 await verifySeller(c);
 let errors=0,processed=0,synced=0;
 // Skip simulator/test events in production; they can never alter a student's financial status.
 const events=await db(W+"?processed_at=is.null&order=received_at.asc&limit=8");
 for(const e of events){
  try{if(e.live_mode!==false)await handleEvent(e,c);await db(W+"?event_key=eq."+q(e.event_key),"PATCH",{processed_at:new Date().toISOString()});processed++;}
  catch{errors++;}
 }
 const candidates=await db(S+"?status=neq.cancelled&order=last_sync.asc.nullsfirst&limit=3");
 for(const s of candidates){try{await reconcile(s,c);synced++;}catch{errors++;await db(S+"?id=eq."+q(s.id),"PATCH",{last_sync:new Date().toISOString()});}}
 await db(C+"?id=eq.true","PATCH",{last_run:new Date().toISOString()});
 return json({ok:errors===0,processed,synced,errors});
}
async function summary(){
 const subs=await db(S+"?select=id,user_id,status,first_cycle,billing_day&order=created_at.desc&limit=1000");
 const due=today();const invoices=await db(I+"?select=subscription_id,cycle_due,status&cycle_due=gte."+q(new Date(Date.now()-45*86400000).toISOString().slice(0,10))+"&status=eq.paid&limit=1000");
 const byId=new Map(subs.map((s:any)=>[s.id,s.user_id]));
 return {active:subs.filter((s:any)=>s.status!=="cancelled").map((s:any)=>({user_id:s.user_id,status:s.status,first_cycle:s.first_cycle})),paid:invoices.filter((i:any)=>byId.has(i.subscription_id)).map((i:any)=>({user_id:byId.get(i.subscription_id),due_date:i.cycle_due}))};
}
async function status(uid:string,c:any,coach:boolean){
 const offer=(await db(O+"?user_id=eq."+q(uid)))[0];
 const subs=await db(S+"?user_id=eq."+q(uid)+"&order=created_at.desc&limit=12");
 const s=subs.find((x:any)=>x.status!=="cancelled")||subs[0];
 const billing=(await db("student_billing_settings?select=plan_type,billing_day,plan_start_date&user_id=eq."+q(uid)))[0];
 const eligible=billing?.plan_type==="mensal"&&billing.plan_start_date&&billing.billing_day===Number(billing.plan_start_date.slice(-2))&&billing.billing_day<=28;
 const day=today(), due=eligible?cycleDate(billing.billing_day,day):null;
 const manual=due?(await db("student_payments?select=status&user_id=eq."+q(uid)+"&due_date=eq."+q(due)))[0]:null;
 const history=s?await db(I+"?subscription_id=eq."+q(s.id)+"&select=cycle_due,amount,status,provider_status&order=cycle_due.desc&limit=24"):[];
 const currentPaid=history.some((i:any)=>i.cycle_due===due&&i.status==="paid")||manual?.status==="paid";
 return {enabled:!!c?.enabled,coach,eligible:!!eligible,offer:offer?{enabled:offer.enabled,amount:offer.amount,billing_day:offer.billing_day,version:offer.version}:null,subscription:s?.status||"none",billing_day:billing?.billing_day||null,amount:s?.amount||offer?.amount||null,cycle:due,payment:currentPaid?"Pago":"Não pago",canCreate:!!c?.enabled&&!coach&&eligible&&offer?.enabled&&offer.billing_day===billing.billing_day&&offer.plan_start===billing.plan_start_date&&day===due&&day>=billing.plan_start_date&&!currentPaid&&manual?.status!=="waived"&&!subs.some((x:any)=>x.status!=="cancelled"||x.first_cycle===day),checkout:!coach&&s?.status==="pending"&&s.first_cycle===day?s.checkout_url:null,history};
}
Deno.serve(async req=>{
 if(url!==prod)return json({},503);
 const allowed=req.headers.get("origin")===origin?origin:"";
 if(req.method==="OPTIONS")return allowed?json({},200,allowed):json({},403);
 if(req.method!=="POST")return json({},405,allowed);
 try{
 const c=await control();
 if(new URL(req.url).searchParams.get("reconcile")==="1")return await scheduled(req,c);
 if(!allowed)return json({},403);
 const actor=await auth(req);if(!actor)return json({},401,allowed);
 const input=await req.json();const coach=await isCoach(actor.id);
 if(input.action==="coach-summary"){if(!coach)return json({},403,allowed);return json(await summary(),200,allowed);}
 const uid=coach?input.targetStudent:actor.id;if(!uuid(uid))return json({},400,allowed);
 if(coach&&uid===actor.id)return json({},403,allowed);
 if(input.action==="status")return json(await status(uid,c,coach),200,allowed);
 if(input.action==="offer"){
  if(!coach||!c?.enabled||typeof input.enabled!=="boolean")return json({},403,allowed);
  const amount=Number(input.amount);
  if(input.enabled&&(!Number.isFinite(amount)||cents(amount)<100||cents(amount)>1000000||Math.abs(amount-cents(amount)/100)>0.000001))return json({error:"Valor inválido"},400,allowed);
  const ok=await db("rpc/mp_live_set_offer","POST",{uid,actor:actor.id,price:input.enabled?amount:0,allow:input.enabled});
  return ok?json(await status(uid,c,coach),200,allowed):json({error:"Plano mensal compatível ou cancelamento prévio necessário."},409,allowed);
 }
 const s=await current(uid);
 if(input.action==="refresh"){
  if(s){await verifySeller(c);await reconcile(s,c);}
  return json(await status(uid,c,coach),200,allowed);
 }
 if(input.action==="cancel"){
  if(!s?.provider_id||input.confirm!==true)return json({error:"Assinatura sem identificação ou confirmação."},409,allowed);
  await verifySeller(c);
  const p=await mp("/preapproval/"+q(s.provider_id),"PUT",{status:"cancelled"});
  if(p.status!=="cancelled")throw Error("Cancelamento não confirmado");
  await refreshSubscription(s,c);
  return json(await status(uid,c,coach),200,allowed);
 }
 if(input.action==="create"){
  if(coach||!c?.enabled||input.consent!==true||!uuid(input.version)||typeof input.amount!=="number"||!Number.isFinite(input.amount)||cents(input.amount)<100||!actor.email||!actor.email_confirmed_at||/@testuser\.com$/i.test(actor.email))return json({error:"Confirme a adesão com sua conta."},403,allowed);
  await verifySeller(c);
  const ref=await db("rpc/mp_live_reserve","POST",{uid,expected_version:input.version,expected_amount:Number(input.amount)});
  if(!uuid(ref))return json({error:"Não disponível. Verifique o vencimento ou pagamento manual."},409,allowed);
  const reserved=(await db(S+"?id=eq."+q(ref)))[0];
  const p=await mp("/preapproval","POST",monthlyRequest(reserved,actor.email,back));
  if(!validId(p.id)||p.external_reference!==ref||p.status!=="pending"||String(p.collector_id)!==c.seller_id)throw Error("Resposta divergente");
  const checkout=safeCheckout(p.init_point);
  await db(S+"?id=eq."+q(ref)+"&status=eq.creating","PATCH",{provider_id:p.id,status:"pending",checkout_url:checkout});
  return json({checkout},200,allowed);
 }
 return json({},400,allowed);
 }catch{return json({error:"Não foi possível concluir com segurança. Não repita uma contratação pendente; consulte o coach."},500,allowed);}
});
