import {test} from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {sandboxEnabled, safeCheckout, monthlyRequest, signatureValid, normalizeInvoice, currentPayment, PRODUCTION_PROJECT} from "./core.mjs";
test("bloqueia produção, token real e configuração ausente",()=>{
 const cfg={MP_SANDBOX_ENABLED:"true",MP_TEST_PROJECT_REF:"abcdefghijklmnopqrst",SUPABASE_URL:"https://abcdefghijklmnopqrst.supabase.co",MP_TEST_ACCESS_TOKEN:"TEST-ficticio",MP_TEST_WEBHOOK_SECRET:"fake",MP_TEST_USER_ID:"fake",MP_TEST_PAYER_EMAIL:"test@example.com",MP_TEST_RETURN_URL:"https://example.com"};
 const read=k=>cfg[k];
 assert.equal(sandboxEnabled(read),true);
 cfg.MP_TEST_ACCESS_TOKEN="APP_USR-fake";assert.equal(sandboxEnabled(read),false);
 cfg.MP_TEST_ACCESS_TOKEN="TEST-fake";cfg.MP_TEST_PROJECT_REF=PRODUCTION_PROJECT;cfg.SUPABASE_URL="https://"+PRODUCTION_PROJECT+".supabase.co";assert.equal(sandboxEnabled(read),false);
 assert.equal(sandboxEnabled(()=>undefined),false);
});
test("mensalidade fixa, consentimento no checkout e dia válido",()=>{
 const r=monthlyRequest("ref","test@example.com","https://example.com",15);
 assert.equal(r.auto_recurring.frequency,1);assert.equal(r.auto_recurring.transaction_amount,129.90);assert.equal(r.status,"pending");
 assert.throws(()=>monthlyRequest("ref","test@example.com","https://example.com",31));
 assert.throws(()=>safeCheckout("https://mercadopago.com.br.evil.example"));assert.throws(()=>safeCheckout("http://www.mercadopago.com.br"));
 assert.equal(safeCheckout("https://www.mercadopago.com.br/subscriptions/checkout"),"https://www.mercadopago.com.br/subscriptions/checkout");
});
test("webhook HMAC correto, adulterado e replay antigo",async()=>{
 const make=(id,ts,secret)=>{const hash=createHmac("sha256",secret).update("id:"+id+";request-id:req1;ts:"+ts+";").digest("hex");return new Request("https://example.com?data.id=abc",{headers:{"x-request-id":"req1","x-signature":"ts="+ts+",v1="+hash}});};
 const ts=Math.floor(Date.now()/1000);
 assert.equal(await signatureValid(make("abc",ts,"secret"),"secret"),true);
 assert.equal(await signatureValid(make("def",ts,"secret"),"secret"),false);
 assert.equal(await signatureValid(make("abc",ts-1000,"secret"),"secret"),false);
});
test("somente pagamento aprovado e verificado marca pago; recusa e estorno não",()=>{
 const s={id:"local",provider_id:"mp",amount:129.90};
 const i={id:1,preapproval_id:"mp",currency_id:"BRL",transaction_amount:"129.90",debit_date:"2026-12-15T12:00:00Z",last_modified:"2026-12-15T12:00:00Z",payment:{id:2}};
 const p={id:2,live_mode:false,currency_id:"BRL",transaction_amount:129.90,date_last_updated:"2026-12-15T12:00:00Z",status:"approved"};
 const good=normalizeInvoice(i,p,s);assert.equal(good.status,"paid");
 assert.equal(currentPayment([good],"2026-12-20"),"Pago");assert.equal(currentPayment([good],"2027-01-20"),"Não pago");
 for(const status of ["authorized","pending","rejected","refunded","charged_back"])assert.equal(normalizeInvoice(i,{...p,status},s).status,"pending");
 assert.equal(normalizeInvoice(i,null,s).status,"pending");
 assert.throws(()=>normalizeInvoice(i,{...p,live_mode:true},s));assert.throws(()=>normalizeInvoice(i,{...p,transaction_amount:1},s));
 assert.throws(()=>normalizeInvoice({...i,preapproval_id:"wrong"},p,s));
});
