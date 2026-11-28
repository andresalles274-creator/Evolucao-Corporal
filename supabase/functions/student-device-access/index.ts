import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
const allowedOrigin='https://andresalles274-creator.github.io';
const headers={'Access-Control-Allow-Origin':allowedOrigin,'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers});
export async function hashSecret(value:string){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))).map(x=>x.toString(16).padStart(2,'0')).join('');}
const validId=(s:unknown)=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
export async function handleDeviceAccess(req:Request,admin:any,salt:string,verifier:any){
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST')return reply(405,{error:'Método não permitido.'});
 if(Number(req.headers.get('content-length')||0)>65000)return reply(413,{error:'Solicitação muito extensa.'});
 const text=await req.text();if(text.length>65000)return reply(413,{error:'Solicitação muito extensa.'});
 let b;try{b=JSON.parse(text);}catch{return reply(400,{error:'Solicitação inválida.'});}
 if(!b||typeof b!=='object')return reply(400,{error:'Solicitação inválida.'});
 if(b.action==='request'||b.action==='status'){
  if(typeof b.secret!=='string'||!/^[0-9a-f]{64}$/.test(b.secret))return reply(400,{error:'Reabra o aplicativo para solicitar acesso.'});
  const secret_hash=await hashSecret(b.secret);
  if(b.action==='request'){
   const ip=req.headers.get('x-forwarded-for')?.split(',')[0].trim()||'unknown';
   const r=await admin.rpc('request_student_device',{p_email:b.email,p_hash:secret_hash,p_payload:b.intake||null,p_label:b.device||'',p_ip_hash:await hashSecret(salt+ip)});
   return r.error?reply(400,{error:r.error.message}):reply(200,r.data);
  }
  const r=await admin.from('student_device_requests').select('*').eq('secret_hash',secret_hash).maybeSingle();
  if(r.error)return reply(503,{error:'Não foi possível verificar sua liberação.'});
  const d=r.data;if(!d)return reply(404,{error:'Solicite novamente o acesso.'});
  if(new Date(d.expires_at).getTime()<Date.now())return reply(200,{status:'expired'});
  if(d.status!=='approved')return reply(200,{status:d.status,code:d.approval_code});
  const [p,a,c]=await Promise.all([
   admin.from('profiles').select('is_active').eq('user_id',d.user_id).maybeSingle(),
   admin.from('student_access_controls').select('is_suspended').eq('user_id',d.user_id).maybeSingle(),
   admin.from('coach_users').select('user_id').eq('user_id',d.user_id).maybeSingle()
  ]);
  if(p.error||a.error||c.error)return reply(503,{error:'Não foi possível verificar sua liberação.'});
  if(!p.data?.is_active||a.data?.is_suspended!==false||c.data)return reply(200,{status:'denied'});
  // Claim once: parallel polls cannot issue two sessions for the same approval.
  const claim=await admin.from('student_device_requests').update({status:'issuing'}).eq('id',d.id).eq('status','approved').select('id').maybeSingle();
  if(claim.error)return reply(503,{error:'Tente verificar novamente.'});
  if(!claim.data)return reply(200,{status:'issuing'});
  try{
   const generated=await admin.auth.admin.generateLink({type:'magiclink',email:d.email});
   if(generated.error||generated.data?.user?.id!==d.user_id||!generated.data?.properties?.hashed_token)throw Error('link');
   const verified=await verifier.auth.verifyOtp({token_hash:generated.data.properties.hashed_token,type:'magiclink'});
   if(verified.error||verified.data?.user?.id!==d.user_id||!verified.data?.session)throw Error('session');
   const latest=await admin.from('student_access_controls').select('is_suspended').eq('user_id',d.user_id).maybeSingle();
   if(latest.error||latest.data?.is_suspended!==false)throw Error('blocked');
   const consumed=await admin.from('student_device_requests').update({status:'consumed'}).eq('id',d.id).eq('status','issuing').select('id').maybeSingle();
   if(consumed.error||!consumed.data)throw Error('blocked');
   return reply(200,{status:'ready',session:{access_token:verified.data.session.access_token,refresh_token:verified.data.session.refresh_token}});
  }catch{
   await admin.from('student_device_requests').update({status:'approved'}).eq('id',d.id).eq('status','issuing');
   return reply(503,{error:'Não foi possível concluir a entrada. Toque em Verificar liberação.'});
  }
 }
 if(!['approve','deny'].includes(b.action)||!validId(b.id))return reply(400,{error:'Solicitação inválida.'});
 const authorization=req.headers.get('authorization')||'';
 if(!authorization.startsWith('Bearer '))return reply(401,{error:'Entre como Coach.'});
 const caller=await admin.auth.getUser(authorization.slice(7));
 if(caller.error||!caller.data?.user)return reply(401,{error:'Sessão expirada.'});
 const coach=await admin.from('coach_users').select('user_id').eq('user_id',caller.data.user.id).maybeSingle();
 if(coach.error)return reply(503,{error:'Não foi possível verificar a permissão do Coach. Tente novamente.'});
 if(!coach.data)return reply(403,{error:'Somente o Coach pode decidir o acesso.'});
 const r=await admin.from('student_device_requests').select('*').eq('id',b.id).maybeSingle();
 if(r.error||!r.data||r.data.status!=='pending'||new Date(r.data.expires_at).getTime()<Date.now())return reply(409,{error:'Solicitação encerrada ou expirada.'});
 if(b.action==='deny'){
  const denied=await admin.from('student_device_requests').update({status:'denied',decided_by:caller.data.user.id,decided_at:new Date().toISOString()}).eq('id',b.id).eq('status','pending').select('id').maybeSingle();
  return denied.error||!denied.data?reply(409,{error:'Não foi possível negar esta solicitação.'}):reply(200,{ok:true});
 }
 if(b.code!==r.data.approval_code)return reply(400,{error:'Confira o código do aparelho com o aluno.'});
 const account=await admin.rpc('student_device_account',{p_email:r.data.email});
 if(account.error)return reply(503,{error:'Não foi possível conferir o cadastro.'});
 let uid=account.data;
 if(!uid){
  if(!r.data.payload)return reply(400,{error:'O aluno precisa preencher o cadastro.'});
  const created=await admin.auth.admin.createUser({email:r.data.email,email_confirm:true,password:crypto.randomUUID()+crypto.randomUUID(),user_metadata:{full_name:r.data.payload.full_name}});
  if(created.error){
   const retry=await admin.rpc('student_device_account',{p_email:r.data.email});
   if(retry.error||!retry.data)return reply(400,{error:'Não foi possível criar o cadastro. Confira o e-mail.'});
   uid=retry.data;
  }else uid=created.data.user.id;
 }
 const approved=await admin.rpc('approve_student_device',{p_request:b.id,p_user:uid,p_coach:caller.data.user.id});
 return approved.error?reply(400,{error:approved.error.message}):reply(200,{ok:true});
}
const url=Deno.env.get('SUPABASE_URL')!,key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
Deno.serve(async req=>{
 // Use a fresh client per request: verifyOtp must never replace another request's admin auth.
 const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const verifier=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 try{return await handleDeviceAccess(req,admin,key,verifier);}catch{return reply(500,{error:'Não foi possível concluir. Tente novamente.'});}
});
