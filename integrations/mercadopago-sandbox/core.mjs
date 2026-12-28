export const PRODUCTION_PROJECT = "gfwdfskjoiyfrbqntkou";
export const PRICE = 129.90;
export function sandboxEnabled(env) {
  const url = env("SUPABASE_URL") || "";
  const ref = env("MP_TEST_PROJECT_REF") || "";
  return env("MP_SANDBOX_ENABLED") === "true" && /^[a-z0-9]{20}$/.test(ref) &&
    ref !== PRODUCTION_PROJECT && url === "https://" + ref + ".supabase.co" &&
    /^APP_USR-/.test(env("MP_TEST_ACCESS_TOKEN") || "") &&
    /^\d+$/.test(env("MP_TEST_SELLER_ID") || "") &&
    /^\d+$/.test(env("MP_TEST_BUYER_ID") || "") &&
    env("MP_TEST_SELLER_ID") !== env("MP_TEST_BUYER_ID") &&
    !!env("MP_TEST_WEBHOOK_SECRET") && !!env("MP_TEST_USER_ID") &&
    isTestEmail(env("MP_TEST_PAYER_EMAIL")) && !!env("MP_TEST_RETURN_URL");
}
export function isTestEmail(email) {
  return typeof email==="string" && /^[a-z0-9_]+@testuser\.com$/i.test(email);
}
export function verifiedTestSeller(identity, expected) {
  return String(identity?.id)===String(expected) && isTestEmail(identity?.email) &&
    (identity?.site_id==="MLB" || identity?.country_id==="BR");
}
export function matchesTestPayment(payment, sellerId, buyerId) {
  return String(payment?.collector_id)===String(sellerId) &&
    String(payment?.payer?.id)===String(buyerId);
}
export function safeCheckout(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || !["www.mercadopago.com.br","www.mercadopago.com"].includes(url.hostname) ||
      url.username || url.password || url.port) throw Error("Checkout inválido");
  return url.href;
}
export function monthlyRequest(reference, email, backUrl, billingDay) {
  if (!Number.isInteger(billingDay) || billingDay < 1 || billingDay > 28) throw Error("Vencimento inválido");
  if (!isTestEmail(email)) throw Error("Comprador não fictício");
  if (new URL(backUrl).protocol !== "https:") throw Error("Retorno inválido");
  return { reason:"Evolução Corporal - mensal (TESTE)", external_reference:reference,
    payer_email:email, back_url:backUrl, status:"pending",
    auto_recurring:{frequency:1,frequency_type:"months",transaction_amount:PRICE,currency_id:"BRL",billing_day:billingDay} };
}
export async function signatureValid(req, secret) {
  const id = new URL(req.url).searchParams.get("data.id");
  const requestId = req.headers.get("x-request-id");
  const sig = req.headers.get("x-signature") || "";
  const parts = Object.fromEntries(sig.split(",").map(s=>s.trim().split("=")));
  if (!id || !/^[a-zA-Z0-9_-]+$/.test(id) || !requestId || !/^\d{10,13}$/.test(parts.ts||"") || !/^[a-f0-9]{64}$/i.test(parts.v1||"")) return false;
  const ts = Number(parts.ts) * (parts.ts.length === 10 ? 1000 : 1);
  if (Math.abs(Date.now()-ts)>10*60*1000) return false;
  const key = await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
  const payload = "id:"+id.toLowerCase()+";request-id:"+requestId+";ts:"+parts.ts+";";
  const bytes = Uint8Array.from(parts.v1.match(/../g).map(v=>parseInt(v,16)));
  return crypto.subtle.verify("HMAC",key,bytes,new TextEncoder().encode(payload));
}
export function normalizeInvoice(invoice, payment, subscription) {
  if (String(invoice.preapproval_id)!==subscription.provider_id || invoice.currency_id!=="BRL" ||
    Math.round(Number(invoice.transaction_amount)*100)!==Math.round(Number(subscription.amount)*100)) throw Error("Cobrança incompatível");
  if (payment && (String(payment.id)!==String(invoice.payment?.id) ||
    payment.currency_id!=="BRL" || Math.round(Number(payment.transaction_amount)*100)!==Math.round(Number(subscription.amount)*100))) throw Error("Pagamento incompatível");
  const date = String(invoice.debit_date || "").slice(0,10);
  const modified = new Date(payment?.date_last_updated || invoice.last_modified);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(modified.getTime())) throw Error("Datas inválidas");
  const status = payment?.status || "pending";
  return {provider_invoice_id:String(invoice.id),subscription_id:subscription.id,provider_payment_id:payment?String(payment.id):null,
    due_date:date,amount:subscription.amount,provider_status:status,
    status:status==="approved"?"paid":"pending",provider_updated_at:modified.toISOString()};
}
export function currentPayment(invoices, today, day=1) {
  const eligible = invoices.filter(x=>x.due_date<=today).sort((a,b)=>b.due_date.localeCompare(a.due_date) || b.provider_updated_at.localeCompare(a.provider_updated_at));
  const [y,m,d]=today.split("-").map(Number);
  const cycle=new Date(Date.UTC(y,m-1-(d<day?1:0),day)).toISOString().slice(0,7);
  return eligible[0]?.status === "paid" && eligible[0].due_date.slice(0,7)===cycle ? "Pago" : "Não pago";
}

