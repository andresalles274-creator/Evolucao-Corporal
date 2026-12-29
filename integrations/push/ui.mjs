import {nativePhonePush} from "../native-push/ui.mjs?v=1";
export function createPhonePush({db,account,notify}){
 const native=nativePhonePush();
 let nativeState='off';
 const supported=()=>('serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window&&window.isSecureContext);
 let ready=false,busy=false,last=0,identity='';
 const rpc=async(name,params)=>{const r=await db.rpc(name,params);if(r.error)throw r.error;return r.data;};
 const reg=()=>Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('Aplicativo ainda carregando')),10000))]);
 function update(){
  document.querySelectorAll('[data-phone-push-banner]').forEach(b=>b.hidden=ready||!account()||account().coach);
  document.querySelectorAll('[data-phone-push]').forEach(b=>{
   b.hidden=!account()||account().coach;
   b.disabled=busy;
   b.textContent=ready?'✓ Notificações do celular ativadas':NotificationState()==='denied'?'🔔 Permissão de notificações bloqueada':'🔔 Ativar notificações do celular';
  });
  document.querySelectorAll('[data-phone-push-off]').forEach(b=>{b.hidden=!ready||!account()||account().coach;b.disabled=busy;});
 }
 function NotificationState(){if(native)return nativeState;return 'Notification' in window?Notification.permission:'unsupported';}
 function decode(key){const pad='='.repeat((4-key.length%4)%4);return Uint8Array.from(atob((key+pad).replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));}
 async function register(sub,uid){
  if(account()?.id!==uid||account()?.coach)throw Error('Conta alterada');
  const j=sub.toJSON();
  if(!await rpc('ec_push_register',{p_endpoint:j.endpoint,p_p256dh:j.keys.p256dh,p_auth:j.keys.auth}))throw Error('Ativação não confirmada');
  if(account()?.id===uid){ready=true;update();}
 }
 async function activate(){
  const a=account();if(!a||a.coach||busy)return;
  if(native){
   busy=true;update();
   try {
    if(!await rpc('ec_native_pilot_available')){notify('As notificações nativas estão em fase de liberação. Seus avisos continuam disponíveis no aplicativo.',true);return;}
    const r=await native('enable',a.id);nativeState=r.status;
    if(r.status==='denied'){notify('Autorize notificações nas configurações do aplicativo Evolução Corporal.',true);return;}
    if(r.status!=='ready'||!r.token||account()?.id!==a.id)throw Error('Não foi possível ativar');
    if(!await rpc('ec_native_register',{p_token:r.token}))throw Error('Inscrição não confirmada');
    ready=true;notify('Notificações do celular ativadas.');
   } catch {ready=false;notify('Não foi possível ativar. Confira a conexão e tente novamente.',true);}
   finally {busy=false;update();}
   return;
  }
  if(!supported())return notify('Este aplicativo não oferece notificações push. Abra pelo Chrome e instale na tela inicial; no iPhone, abra pelo ícone adicionado à tela inicial.',true);
  if(Notification.permission==='denied')return notify('Autorize notificações nas configurações do navegador e do celular.',true);
  busy=true;update();
  try{
   // Keep permission request directly in the user's click event.
   const permission=await Notification.requestPermission();
   if(permission!=='granted'){notify('Permissão de notificações não concedida.',true);return;}
   const key=await rpc('ec_push_public_key');if(!key)throw Error('Notificações ainda indisponíveis');
   const registration=await reg();let sub=await registration.pushManager.getSubscription();
   if(sub&&sub.options?.applicationServerKey){
    const expected=decode(key),current=new Uint8Array(sub.options.applicationServerKey);
    if(expected.length!==current.length||expected.some((v,i)=>v!==current[i])){await sub.unsubscribe();sub=null;}
   }
   sub=sub||await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decode(key)});
   await register(sub,a.id);notify('Notificações do celular ativadas.');
  }catch{notify('Não foi possível ativar. Verifique a conexão e tente novamente.',true);}
  finally{busy=false;update();}
 }
 async function disable(silent=false){
  if(native){
   const a=account(),uid=a?.id||identity;
   if(!uid)return;
   busy=true;update();
   try{const r=await native('disable',uid);if(r.token)await rpc('ec_native_unregister',{p_token:r.token});
    if(!silent)notify('Notificações desativadas neste aparelho.');
   }catch{if(!silent)notify('Confira as permissões do aparelho para concluir a desativação.',true);}
   finally{ready=false;nativeState='off';busy=false;update();}
   return;
  }
  if(!supported())return;
  busy=true;update();
  try{
   const r=await reg(),sub=await r.pushManager.getSubscription();
   if(sub){try{await rpc('ec_push_unregister',{p_endpoint:sub.endpoint});}finally{await sub.unsubscribe();}}
   ready=false;if(!silent)notify('Notificações do celular desativadas neste aparelho.');
  }catch{ready=false;if(!silent)notify('Confira as permissões do aparelho para concluir a desativação.',true);}
  finally{busy=false;update();}
 }
 async function sync(){
  const a=account(),key=a&&!a.coach?a.id:'';
  if(key!==identity){identity=key;ready=false;last=0;}
  update();
  if(native){
   if(!key||busy||Date.now()-last<60000)return;
   last=Date.now();busy=true;
   try{if(!await rpc('ec_native_pilot_available')){ready=false;return;}
    const r=await native('status',key);nativeState=r.status;
    ready=r.status==='ready'&&!!r.token&&account()?.id===key&&!!await rpc('ec_native_register',{p_token:r.token});
   }catch{ready=false;}finally{busy=false;update();}
   return;
  }
  if(!key||!supported()||Notification.permission!=='granted'||busy||Date.now()-last<60000)return;
  last=Date.now();busy=true;
  try{const sub=await (await reg()).pushManager.getSubscription();if(sub&&account()?.id===key)await register(sub,key);else ready=false;}
  catch{ready=false;}finally{busy=false;update();}
 }
 document.addEventListener('click',e=>{
  if(e.target.closest?.('[data-phone-push]')){e.preventDefault();if(ready)notify('Este aparelho já está inscrito nas notificações.');else activate();}
  if(e.target.closest?.('[data-phone-push-off]')){e.preventDefault();disable();}
 });
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync();});
 return {sync,disable};
}
