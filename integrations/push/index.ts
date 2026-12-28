import { createClient } from "npm:@supabase/supabase-js@2.49.8";
import webpush from "npm:web-push@3.6.7";
import {dispatchNative} from "../native-push/fcm.ts";
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
const SUBJECT="https://andresalles274-creator.github.io/Evolucao-Corporal/";
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json","cache-control":"no-store"}});
async function rpc(name:string,args:Record<string,unknown>={}){
 const {data,error}=await db.rpc(name,args);if(error)throw Error(name);return data;
}
function validEndpoint(endpoint:string){
 try{const u=new URL(endpoint);
 return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&(u.hostname==="fcm.googleapis.com"||u.hostname==="updates.push.services.mozilla.com"||u.hostname.endsWith(".push.apple.com")||u.hostname.endsWith(".notify.windows.com"));
 }catch{return false;}
}
Deno.serve(async(req)=>{
 if(req.method!=="POST")return reply({error:"method"},405);
 const token=req.headers.get("x-ec-push-token");
 if(!token||token.length>100)return reply({error:"unauthorized"},401);
 try{
  if(!await rpc("ec_push_job_auth",{p_token:token}))return reply({error:"unauthorized"},401);
  let keys=await rpc("ec_push_keys");
  if(!keys?.publicKey||!keys?.privateKey){
   const k=webpush.generateVAPIDKeys();
   keys=await rpc("ec_push_keys",{p_public:k.publicKey,p_private:k.privateKey});
  }
  if(!keys?.publicKey||!keys?.privateKey)throw Error("keys");
  const rows=await rpc("ec_push_claim");
  let sent=0,failed=0;
  for(let start=0;start<rows.length;start+=10){
   await Promise.all(rows.slice(start,start+10).map(async(r:any)=>{
    let status="retry";
    try{
     if(!validEndpoint(r.endpoint))status="permanent";
     else{
      const payload=JSON.stringify({id:r.notice_id,title:r.title,body:r.kind==="billing"?"Abra o Evolução Corporal para conferir seu plano." :(r.preview||"Você tem uma mensagem. Abra o aplicativo para ler."),kind:r.kind});
      const details=webpush.generateRequestDetails({endpoint:r.endpoint,keys:{p256dh:r.p256dh,auth:r.auth}},payload,{vapidDetails:{subject:SUBJECT,publicKey:keys.publicKey,privateKey:keys.privateKey},TTL:86400,urgency:"high",topic:r.notice_id.replaceAll("-","").slice(0,32)});
      const headers=new Headers();for(const [k,v] of Object.entries(details.headers))if(k.toLowerCase()!=="content-length")headers.set(k,String(v));
      const response=await fetch(details.endpoint,{method:"POST",headers,body:details.body?new Uint8Array(details.body):undefined,redirect:"error",signal:AbortSignal.timeout(10000)});
      status=response.ok?"sent":[404,410].includes(response.status)?"gone":[400,413].includes(response.status)?"permanent":"retry";
      await response.body?.cancel();
     }
    }catch{status="retry";}
    await rpc("ec_push_result",{p_notice:r.notice_id,p_subscription:r.subscription_id,p_attempt:r.attempts,p_status:status});
    if(status==="sent")sent++;else failed++;
   }));
  }
  let native;
  try{native=await dispatchNative(rpc,Deno.env.get("EC_FCM_SERVICE_ACCOUNT"));}
  catch{native={error:"native_dispatch_failed"};}
  return reply({ok:true,claimed:rows.length,sent,failed,native});
 }catch{return reply({error:"dispatch_failed"},500);}
});
