import {sandboxEnabled, PRICE, monthlyRequest, safeCheckout, signatureValid, normalizeInvoice, currentPayment, verifiedTestSeller, matchesTestPayment} from "./core.mjs";
const env = (name)=>Deno.env.get(name);
const json=(body,status=200,origin="")=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store","Access-Control-Allow-Origin":origin,"Vary":"Origin","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"}});
const validId=(x)=>typeof x==="string" && /^[a-zA-Z0-9_-]{1,100}$/.test(x);
async function api(path,method="GET",body){
 const r=await fetch("https://api.mercadopago.com"+path,{method,headers:{Authorization:"Bearer "+env("MP_TEST_ACCESS_TOKEN"),"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error("Falha API Mercado Pago: "+r.status);
 return r.json();
}
async function checkSeller(){
 const identity=await api("/users/me");
 if(!verifiedTestSeller(identity,env("MP_TEST_SELLER_ID")))throw Error("Vendedor fictício não confirmado");
}
async function db(path,method="GET",body){
 const key=env("SUPABASE_SERVICE_ROLE_KEY");
 const r=await fetch(env("SUPABASE_URL")+"/rest/v1/"+path,{method,headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json",Prefer:"return=representation"},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error("Falha banco: "+r.status);
 const value=await r.text();return value?JSON.parse(value):null;
}
const qs=(v)=>encodeURIComponent(String(v));
const subscriptions="mp_sandbox_subscriptions";
const invoices="mp_sandbox_invoices";
async function subscriptionByProvider(id){
 return (await db(subscriptions+"?provider_id=eq."+qs(id)))[0];
}
async function refreshInvoice(id){
 const i=await api("/authorized_payments/"+qs(id));
 if(String(i.id)!==id||!validId(i.preapproval_id))throw Error("Fatura inválida");
 const s=await subscriptionByProvider(i.preapproval_id);
 if(!s)return;
 const p=i.payment?.id?await api("/v1/payments/"+qs(i.payment.id)):null;
 if(p&&!matchesTestPayment(p,env("MP_TEST_SELLER_ID"),env("MP_TEST_BUYER_ID")))throw Error("Titular da cobrança incompatível");
 const record=normalizeInvoice(i,p,s);
 await db("rpc/mp_sandbox_record_invoice","POST",{p:record});
}
async function refreshSubscription(id){
 const s=await subscriptionByProvider(id);
 if(!s)return;
 const p=await api("/preapproval/"+qs(id));
 if(String(p.id)!==id||p.external_reference!==s.id||String(p.collector_id)!==env("MP_TEST_SELLER_ID")||!["pending","authorized","paused","cancelled"].includes(p.status))throw Error("Assinatura incompatível");
 const date=new Date(p.last_modified);
 if(!Number.isFinite(date.getTime()))throw Error("Data inválida");
 await db(subscriptions+"?id=eq."+qs(s.id)+"&provider_updated_at=lt."+qs(date.toISOString()),"PATCH",{status:p.status,provider_updated_at:date.toISOString()});
}
async function reconcile(id){
 await refreshSubscription(id);
 const result=await api("/authorized_payments/search?preapproval_id="+qs(id)+"&offset=0&limit=12");
 if(!Array.isArray(result.results)||Number(result.paging?.total)>12)throw Error("Histórico requer revisão");
 for(const invoice of result.results){if(String(invoice.preapproval_id)!==id||!validId(String(invoice.id)))throw Error("Fatura incompatível");await refreshInvoice(String(invoice.id));}
}
async function authenticate(req){
 const bearer=req.headers.get("Authorization")||"";
 if(!bearer.startsWith("Bearer "))return null;
 const key=env("SUPABASE_SERVICE_ROLE_KEY");
 const r=await fetch(env("SUPABASE_URL")+"/auth/v1/user",{headers:{apikey:key,Authorization:bearer},signal:AbortSignal.timeout(10000)});
 if(!r.ok)return null;
 return r.json();
}
Deno.serve(async (req)=>{
 if(!sandboxEnabled(env))return json({error:"Homologação desativada."},503);
 const origin=req.headers.get("origin")||"";
 const allowedOrigin=new URL(env("MP_TEST_RETURN_URL")).origin;
 const cors=origin===allowedOrigin?origin:"";
 if(req.method==="OPTIONS")return origin===allowedOrigin?json({},200,cors):json({},403);
 if(req.method!=="POST")return json({},405,cors);
 try {
  const url=new URL(req.url);
  if(url.searchParams.get("reconcile")==="1"){
   const token=req.headers.get("x-mp-reconcile")||"";
   if(!/^[a-f0-9]{64}$/.test(token))return json({},401);
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,"0")).join("");
   const credentials=await db("mp_sandbox_reconcile_control?select=id&id=eq.true&token_hash=eq."+hash);
   if(credentials.length!==1)return json({},401);
   await checkSeller();
   const active=await db(subscriptions+"?select=provider_id&status=neq.cancelled&provider_id=not.is.null&limit=2");
   if(active.length>1)throw Error("Homologação isolada");
   for(const row of active){if(validId(row.provider_id))await reconcile(row.provider_id);}
   await db("mp_sandbox_reconcile_control?id=eq.true","PATCH",{last_success:new Date().toISOString()});
   return json({ok:true,environment:"test",reconciled:active.length});
  }
  if(url.searchParams.has("data.id")){
   if(!await signatureValid(req,env("MP_TEST_WEBHOOK_SECRET")))return json({},401);
   const event=await req.json(),id=url.searchParams.get("data.id");
   if(String(event.user_id)!==env("MP_TEST_SELLER_ID") || String(event.data?.id).toLowerCase()!==id.toLowerCase())return json({},400);
   await checkSeller();
   if(event.type==="subscription_preapproval")await refreshSubscription(id);
   else if(event.type==="subscription_authorized_payment")await refreshInvoice(id);
   else if(event.type==="payment"){
    const match=(await db(invoices+"?provider_payment_id=eq."+qs(id)))[0];
    if(match)await refreshInvoice(match.provider_invoice_id);
    else {
     const result=await api("/authorized_payments/search?payment_id="+qs(id)+"&offset=0&limit=12");
     for(const invoice of result.results||[]){if(String(invoice.payment?.id)===id&&validId(String(invoice.id)))await refreshInvoice(String(invoice.id));}
    }
   }
   return json({ok:true});
  }
  if(origin!==allowedOrigin)return json({},403,cors);
  const actor=await authenticate(req);if(!actor)return json({},401,cors);
  const input=await req.json();
  const uid=env("MP_TEST_USER_ID");
  const coach=(await db("coach_users?select=user_id&user_id=eq."+qs(actor.id))).length>0;
  const self=actor.id===uid;
  if(!self&&!coach)return json({},403,cors);
  if(input.action==="verify"){
   if(!coach)return json({},403,cors);
   await checkSeller();return json({ok:true,environment:"test"},200,cors);
  }
  if(coach&&!self&&input.targetStudent!==uid)return json({},403,cors);
  const s=(await db(subscriptions+"?user_id=eq."+qs(uid)+"&status=neq.cancelled"))[0];
  if(input.action==="refresh"){
   if(s?.provider_id){await checkSeller();await reconcile(s.provider_id);}
   return json({ok:true},200,cors);
  }
  if(input.action==="status"){
   const all=(await db(subscriptions+"?user_id=eq."+qs(uid)+"&order=created_at.desc"));
   const latest=s||all[0];
   const history=latest?await db(invoices+"?subscription_id=eq."+qs(latest.id)+"&order=due_date.desc"):[];
   const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
   return json({environment:"test",canManage:self,amount:PRICE,subscription:latest?.status||"none",billingDay:latest?.billing_day||null,
      checkout:self&&latest?.status==="pending"?latest.checkout_url:null,payment:currentPayment(history,today,latest?.billing_day),
      history:history.map((x)=>({due_date:x.due_date,status:x.status,provider_status:x.provider_status,amount:x.amount}))},200,cors);
  }
  if(!self)return json({},403,cors);
  if(input.action==="create"){
   if(input.consent!==true)return json({error:"Confirme a autorização."},400,cors);
   if(s)return json({error:"Já existe uma assinatura ou criação pendente."},409,cors);
   const profile=(await db("profiles?select=user_id,is_active&user_id=eq."+qs(uid)))[0];
   if(!profile?.is_active)return json({},403,cors);
   const settings=(await db("student_billing_settings?select=billing_day,plan_type&user_id=eq."+qs(uid)))[0];
   if(settings?.plan_type!=="mensal")return json({error:"Configure o plano mensal fictício primeiro."},409,cors);
   await checkSeller();
   const reference=crypto.randomUUID();
   const request=monthlyRequest(reference,env("MP_TEST_PAYER_EMAIL"),env("MP_TEST_RETURN_URL"),settings.billing_day);
   // Reserva exclusiva: falha ambígua não deve criar outra assinatura automaticamente.
   await db(subscriptions,"POST",{id:reference,user_id:uid,amount:PRICE,billing_day:settings.billing_day});
   const p=await api("/preapproval","POST",request);
   if(!validId(p.id)||p.external_reference!==reference||p.status!=="pending"||String(p.collector_id)!==env("MP_TEST_SELLER_ID"))throw Error("Resposta inesperada");
   const checkout=safeCheckout(p.init_point);
   await db(subscriptions+"?id=eq."+qs(reference),"PATCH",{provider_id:p.id,status:"pending",checkout_url:checkout});
   return json({checkout},200,cors);
  }
  if(input.action==="cancel"){
   if(!s?.provider_id||input.confirm!==true)return json({},409,cors);
   await checkSeller();
   const result=await api("/preapproval/"+qs(s.provider_id),"PUT",{status:"cancelled"});
   if(result.status!=="cancelled")throw Error("Cancelamento não confirmado");
   await refreshSubscription(s.provider_id);
   return json({ok:true},200,cors);
  }
  return json({},400,cors);
 }catch(_){return json({error:"Não foi possível concluir. Verifique a configuração ou tente novamente sem criar outra assinatura."},500,cors);}
});

