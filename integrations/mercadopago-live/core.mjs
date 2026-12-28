export const validId=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(x);
export const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
export const cents=x=>Math.round(Number(x)*100);
export const today=(d=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
export function cycleDate(day,date){
 if(!Number.isInteger(day)||day<1||day>28||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Data incompatível');
 const [y,m,d]=date.split('-').map(Number);
 return new Date(Date.UTC(y,m-1-(d<day?1:0),day)).toISOString().slice(0,10);
}
export function safeCheckout(value){
 const u=new URL(value);
 if(u.protocol!=='https:'||!['www.mercadopago.com.br','www.mercadopago.com'].includes(u.hostname)||u.username||u.password||u.port)throw Error('Checkout inválido');
 return u.href;
}
export function verifiedSeller(x,id){
 return String(x?.id)===id&&!/@testuser\.com$/i.test(String(x.email||''))&&!x.tags?.includes('test_user')&&(x.site_id==='MLB'||x.country_id==='BR');
}
export function monthlyRequest(s,email,back){
 if(!uuid(s.id)||!Number.isInteger(s.billing_day)||s.billing_day<1||s.billing_day>28||cents(s.amount)<100||cents(s.amount)>1000000||!/^\S+@\S+\.\S+$/.test(email)||/@testuser\.com$/i.test(email))throw Error('Condições inválidas');
 return {reason:'Evolução Corporal - mensal',external_reference:s.id,payer_email:email,back_url:back,status:'pending',auto_recurring:{frequency:1,frequency_type:'months',transaction_amount:Number(s.amount),currency_id:'BRL',billing_day:s.billing_day,billing_day_proportional:false}};
}
export function normalizeInvoice(i,p,s,seller){
 if(!validId(String(i.id))||String(i.preapproval_id)!==s.provider_id||i.currency_id!=='BRL'||cents(i.transaction_amount)!==cents(s.amount))throw Error('Fatura incompatível');
 if(p&&(String(p.id)!==String(i.payment?.id)||String(p.collector_id)!==seller||String(p.payer?.id)!==String(s.payer_id)||p.live_mode!==true||p.currency_id!=='BRL'||cents(p.transaction_amount)!==cents(s.amount)))throw Error('Pagamento incompatível');
 const date=String(i.debit_date||'').slice(0,10);
 const cycle=cycleDate(s.billing_day,date);
 if(cycle<s.first_cycle)throw Error('Ciclo anterior à contratação');
 const modified=new Date(p?.date_last_updated||i.last_modified);
 if(!Number.isFinite(modified.getTime()))throw Error('Data inválida');
 const status=p?.status||'pending';
 return {provider_invoice_id:String(i.id),subscription_id:s.id,provider_payment_id:p?String(p.id):null,cycle_due:cycle,debit_date:date,amount:Number(s.amount),provider_status:status,status:status==='approved'&&Number(p.transaction_amount_refunded||0)===0?'paid':'pending',provider_updated_at:modified.toISOString()};
}
