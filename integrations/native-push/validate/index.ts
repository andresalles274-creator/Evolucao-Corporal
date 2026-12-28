import {createClient} from "npm:@supabase/supabase-js@2.49.8";
import {validateNativeCredential} from "../fcm.ts";
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
const answer=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json","cache-control":"no-store"}});
Deno.serve(async req=>{
 if(req.method!=="POST")return answer({error:"method"},405);
 const token=req.headers.get("x-ec-push-token");
 if(!token||token.length>100)return answer({error:"unauthorized"},401);
 const auth=await db.rpc("ec_push_job_auth",{p_token:token});
 if(auth.error||!auth.data)return answer({error:"unauthorized"},401);
 const config=Deno.env.get("EC_FCM_SERVICE_ACCOUNT");
 if(!config)return answer({ok:false,error:"missing_secret"},503);
 try {
  const result=await validateNativeCredential(config);
  return answer({ok:result.ok,fcmStatus:result.status,delivered:false},result.ok?200:502);
 }catch{return answer({ok:false,error:"credential_or_connection_failed",delivered:false},502);}
});
