// Only the device holds the random secret; the server stores its SHA-256 digest.
export function createDeviceAccess({db,url,key,storage=localStorage}){
 const storageKey='ec_pending_device_access_v1';
 const pending=()=>{try{const p=JSON.parse(storage.getItem(storageKey)||'null');return p&&/^[0-9a-f]{64}$/.test(p.secret)?p:null;}catch{return null;}};
 async function call(body){
  const response=await fetch(url+'/functions/v1/student-device-access',{method:'POST',headers:{'Content-Type':'application/json',apikey:key},body:JSON.stringify(body),cache:'no-store'});
  const result=await response.json();if(!response.ok)throw Error(result.error||'Não foi possível verificar seu acesso.');return result;
 }
 async function request(email,intake=null){
  const secret=Array.from(crypto.getRandomValues(new Uint8Array(32))).map(x=>x.toString(16).padStart(2,'0')).join('');
  const p={secret,email:String(email).trim().toLowerCase()};
  // Fail before submitting if this browser cannot retain the device credential.
  storage.setItem(storageKey,JSON.stringify(p));
  try{const result=await call({action:'request',...p,intake,device:navigator.userAgent.slice(0,180)});storage.setItem(storageKey,JSON.stringify({...p,code:result.code}));return result;}
  catch(error){storage.removeItem(storageKey);throw error;}
 }
 async function check(){
  const p=pending();if(!p)return {status:'none'};
  const result=await call({action:'status',secret:p.secret});
  if(result.status==='ready'){
   if(!result.session?.access_token||!result.session?.refresh_token)throw Error('Não foi possível salvar seu acesso. Tente novamente.');
   const current=await db.auth.getSession();
   if(current.data?.session)throw Error('Já existe uma conta conectada. Reabra o aplicativo para continuar.');
   const saved=await db.auth.setSession(result.session);if(saved.error)throw saved.error;
   storage.removeItem(storageKey);
  }
  return result;
 }
 return {pending,request,check,clear(){storage.removeItem(storageKey)}};
}
