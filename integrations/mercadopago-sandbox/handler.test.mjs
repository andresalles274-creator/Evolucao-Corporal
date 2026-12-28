import {test} from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
test("fluxo de homologação simulado: isolamento, consentimento, cobrança, webhook e cancelamento", async()=>{
 const origin="https://ec-test.example";
 const cfg={MP_SANDBOX_ENABLED:"true",MP_TEST_PROJECT_REF:"abcdefghijklmnopqrst",SUPABASE_URL:"https://abcdefghijklmnopqrst.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"fake",MP_TEST_ACCESS_TOKEN:"APP_USR-fake",MP_TEST_SELLER_ID:"123",MP_TEST_BUYER_ID:"456",MP_TEST_WEBHOOK_SECRET:"fake",MP_TEST_USER_ID:"student",MP_TEST_PAYER_EMAIL:"test_user_456@testuser.com",MP_TEST_RETURN_URL:origin};
 let handler, sub=null, invoice=null, providerStatus="pending", paymentStatus="approved", sellerEmail="real@example.com", writes=0, calls=0;
 const now=new Date().toISOString();
 globalThis.Deno={env:{get:k=>cfg[k]},serve:fn=>handler=fn};
 const json=(v,status=200)=>new Response(JSON.stringify(v),{status});
 globalThis.fetch=async(input,opts={})=>{
  const url=new URL(input),path=url.pathname,m=opts.method||"GET",body=opts.body?JSON.parse(opts.body):undefined;
  if(url.hostname==="api.mercadopago.com"){
    if(path==="/users/me")return json({id:123,email:sellerEmail,site_id:"MLB"});
    if(path==="/preapproval"&&m==="POST"){calls++;return json({id:"sub1",external_reference:body.external_reference,collector_id:123,status:"pending",init_point:"https://www.mercadopago.com.br/subscriptions/checkout"});}
    if(path==="/preapproval/sub1"&&m==="PUT"){providerStatus="cancelled";return json({status:"cancelled"});}
    if(path==="/preapproval/sub1")return json({id:"sub1",external_reference:sub.id,collector_id:123,status:providerStatus,last_modified:new Date(Date.now()+1000).toISOString()});
    if(path==="/authorized_payments/invoice1")return json({id:"invoice1",preapproval_id:"sub1",transaction_amount:129.90,currency_id:"BRL",debit_date:now,last_modified:now,payment:{id:42}});
    if(path==="/v1/payments/42")return json({id:42,collector_id:123,payer:{id:456},transaction_amount:129.90,currency_id:"BRL",status:paymentStatus,date_last_updated:now});
    throw Error("Chamada API fictícia inesperada "+path);
  }
  if(url.origin!==cfg.SUPABASE_URL)throw Error("Rede inesperada");
  if(path==="/auth/v1/user"){const actor=opts.headers.Authorization.split(" ")[1];return actor==="invalid"?json({},401):json({id:actor});}
  if(path.endsWith("/coach_users"))return json(url.searchParams.get("user_id")==="eq.coach"?[{user_id:"coach"}]:[]);
  if(path.endsWith("/profiles"))return json([{user_id:"student",is_active:true}]);
  if(path.endsWith("/student_billing_settings"))return json([{billing_day:1,plan_type:"mensal"}]);
  if(path.endsWith("/mp_sandbox_subscriptions")){
    if(m==="POST"){writes++;sub={...body,status:"creating"};return json([sub]);}
    if(m==="PATCH"){sub={...sub,...body};return json([sub]);}
    return json(sub&&!(sub.status==="cancelled"&&url.searchParams.get("status"))?[sub]:[]);
  }
  if(path.endsWith("/mp_sandbox_record_invoice")){invoice=body.p;return json(null);}
  if(path.endsWith("/mp_sandbox_invoices"))return json(invoice?[invoice]:[]);
  throw Error("Consulta fictícia inesperada "+path);
 };
 await import("./index.ts");
 const action=(actor,action,extra={},o=origin)=>handler(new Request("https://example.com/edge",{method:"POST",headers:{Origin:o,Authorization:"Bearer "+actor,"Content-Type":"application/json"},body:JSON.stringify({action,...extra})}));
 assert.equal((await action("stranger","status")).status,403);
 assert.equal((await action("coach","status",{targetStudent:"other"})).status,403);
 assert.equal((await action("student","create",{consent:true},"https://evil.example")).status,403);
 assert.equal((await action("student","create")).status,400);
 assert.equal((await action("student","create",{consent:true})).status,500);
 assert.equal(calls,0);assert.equal(writes,0);
 sellerEmail="test_user_123@testuser.com";
 assert.equal((await action("coach","verify")).status,200);
 assert.equal((await action("student","create",{consent:true})).status,200);
 assert.equal(calls,1);assert.equal((await action("student","create",{consent:true})).status,409);assert.equal(calls,1);
 assert.equal((await (await action("student","status")).json()).payment,"Não pago");
 const event=async(type,id,signature=true)=>{
   const ts=Math.floor(Date.now()/1000),requestId="request1";
   const hash=createHmac("sha256","fake").update("id:"+id+";request-id:"+requestId+";ts:"+ts+";").digest("hex");
   return handler(new Request("https://example.com/edge?data.id="+id,{method:"POST",headers:{"x-request-id":requestId,"x-signature":"ts="+ts+",v1="+(signature?hash:"0".repeat(64))},body:JSON.stringify({type,user_id:123,data:{id}})}));
 };
 assert.equal((await event("subscription_authorized_payment","invoice1",false)).status,401);
 providerStatus="authorized";assert.equal((await event("subscription_preapproval","sub1")).status,200);
 assert.equal((await event("subscription_authorized_payment","invoice1")).status,200);
 assert.equal(invoice.status,"paid");
 assert.equal((await (await action("coach","status",{targetStudent:"student"})).json()).payment,"Pago");
 paymentStatus="refunded";assert.equal((await event("payment","42")).status,200);assert.equal(invoice.status,"pending");
 assert.equal((await action("student","cancel",{confirm:true})).status,200);assert.equal(sub.status,"cancelled");
 cfg.MP_SANDBOX_ENABLED="false";assert.equal((await action("student","status")).status,503);
});
