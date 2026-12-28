// FCM HTTP v1. The server-only service account JSON is stored in Supabase Edge
// Function Secrets (EC_FCM_SERVICE_ACCOUNT), never in source code or APK.
type Account={project_id:string;client_email:string;private_key:string};
type Rpc=(name:string,args?:Record<string,unknown>)=>Promise<any>;
const project='evolucao-corporal-3dd5e';
const enc=new TextEncoder();
const base64url=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const json64=(obj:unknown)=>base64url(enc.encode(JSON.stringify(obj)));
async function access(account:Account){
 if(account.project_id!==project||!account.client_email||!account.private_key)throw Error('FCM account configuration');
 const key=Uint8Array.from(atob(account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,'')),c=>c.charCodeAt(0));
 const imported=await crypto.subtle.importKey('pkcs8',key,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
 const now=Math.floor(Date.now()/1000);
 const unsigned=json64({alg:'RS256',typ:'JWT'})+'.'+json64({iss:account.client_email,scope:'https://www.googleapis.com/auth/firebase.messaging',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3500});
 const sig=base64url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',imported,enc.encode(unsigned))));
 const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:unsigned+'.'+sig}),signal:AbortSignal.timeout(10000)});
 if(!response.ok){await response.body?.cancel();throw Error('FCM OAuth');}
 const token=(await response.json()).access_token;
 if(typeof token!=='string'||!token)throw Error('FCM OAuth token');
 return token;
}
export async function dispatchNative(rpc:Rpc,config:string|undefined){
 if(!config)return {configured:false,claimed:0,sent:0,failed:0};
 // Authenticate before claiming rows, so a missing or invalid credential cannot exhaust retries.
 const bearer=await access(JSON.parse(config));
 const rows=await rpc('ec_native_claim');
 let sent=0,failed=0;
 for(let start=0;start<rows.length;start+=10){
  await Promise.all(rows.slice(start,start+10).map(async(r:any)=>{
   let status='retry';
   try{
    const data={notice_id:String(r.notice_id),user_id:String(r.user_id),kind:String(r.kind),title:String(r.title),body:r.kind==='billing'?'Abra o Evolução Corporal para conferir seu plano.':String(r.preview||'Você tem uma mensagem. Abra o aplicativo para ler.')};
    const response=await fetch('https://fcm.googleapis.com/v1/projects/'+project+'/messages:send',{method:'POST',headers:{authorization:'Bearer '+bearer,'content-type':'application/json'},body:JSON.stringify({message:{token:r.token,data,android:{priority:'HIGH',ttl:'86400s'}}}),signal:AbortSignal.timeout(10000)});
    if(response.ok){status='sent';await response.body?.cancel();}
    else{
     const e=await response.json().catch(()=>null);
     const fcmCode=e?.error?.details?.find((d:any)=>d['@type']==='type.googleapis.com/google.firebase.fcm.v1.FcmError')?.errorCode;
     status=fcmCode==='UNREGISTERED'?'gone':fcmCode==='INVALID_ARGUMENT'?'permanent':'retry';
    }
   }catch{status='retry';}
   await rpc('ec_native_result',{p_notice:r.notice_id,p_subscription:r.subscription_id,p_attempt:r.attempts,p_status:status});
   if(status==='sent')sent++;else failed++;
  }));
 }
 return {configured:true,claimed:rows.length,sent,failed};
}

// Validate the OAuth credential and send permission without delivering any message.
export async function validateNativeCredential(config:string){
 const bearer=await access(JSON.parse(config));
 const response=await fetch('https://fcm.googleapis.com/v1/projects/'+project+'/messages:send',{
  method:'POST',headers:{authorization:'Bearer '+bearer,'content-type':'application/json'},
  body:JSON.stringify({validate_only:true,message:{topic:'ec-staging-validation',data:{test:'validation-only'}}}),
  signal:AbortSignal.timeout(10000)});
 await response.body?.cancel();
 return {ok:response.ok,status:response.status};
}
