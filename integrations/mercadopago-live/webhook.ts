const allowed=new Set(["payment","subscription_preapproval","subscription_authorized_payment","subscription_preapproval_plan"]);
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const enc=new TextEncoder();
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
Deno.serve(async req=>{
 if(req.method!=="POST")return json({},405);
 if(Deno.env.get("SUPABASE_URL")!=="https://gfwdfskjoiyfrbqntkou.supabase.co")return json({},503);
 const secret=Deno.env.get("MP_LIVE_WEBHOOK_SECRET");
 if(!secret)return json({error:"Webhook ainda não configurado"},503);
 try{
 const url=new URL(req.url);
 const id=url.searchParams.get("data.id");
 const requestId=req.headers.get("x-request-id")||"";
 const signature=Object.fromEntries((req.headers.get("x-signature")||"").split(",").map(x=>x.trim().split("=")));
 if(!id||!/^[a-zA-Z0-9_-]{1,100}$/.test(id)||!/^[a-zA-Z0-9_-]{1,150}$/.test(requestId)||!/^\d{10,13}$/.test(signature.ts||"")||!/^[a-f0-9]{64}$/i.test(signature.v1||""))return json({},401);
 const timestamp=Number(signature.ts)*(signature.ts.length===10?1000:1);
 if(Math.abs(Date.now()-timestamp)>10*60*1000)return json({},401);
 const hmac=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
 const v1=Uint8Array.from(signature.v1.match(/../g)!.map(x=>parseInt(x,16)));
 const manifest="id:"+id.toLowerCase()+";request-id:"+requestId+";ts:"+signature.ts+";";
 if(!await crypto.subtle.verify("HMAC",hmac,v1,enc.encode(manifest)))return json({},401);
 const raw=await req.text();
 if(raw.length>16000)return json({},413);
 const event=JSON.parse(raw);
 if(String(event.data?.id).toLowerCase()!==id.toLowerCase()||!allowed.has(event.type))return json({},400);
 // Signed resource ID is the only link to the provider. Body is not authoritative for payment status.
 const key=hex(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(requestId+":"+id.toLowerCase()+":"+event.type))));
 const dbKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!dbKey)return json({},503);
 const result=await fetch(Deno.env.get("SUPABASE_URL")+"/rest/v1/mp_live_webhook_inbox?on_conflict=event_key",{method:"POST",headers:{apikey:dbKey,Authorization:"Bearer "+dbKey,"Content-Type":"application/json",Prefer:"resolution=ignore-duplicates,return=minimal"},body:JSON.stringify({event_key:key,topic:event.type,resource_id:id,live_mode:typeof event.live_mode==="boolean"?event.live_mode:null}),signal:AbortSignal.timeout(5000)});
 if(!result.ok)return json({},503);
 return json({received:true});
 }catch{return json({},503);}
});