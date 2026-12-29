// Native Android bridge is only injected into the trusted app's main frame.
export function nativePhonePush() {
 const bridge=window.ECNativePush;
 if(!bridge || typeof bridge.postMessage!=='function') return null;
 let seq=0; const pending=new Map();
 bridge.onmessage=({data})=>{
  try { const reply=JSON.parse(data); pending.get(reply.id)?.(reply); } catch {}
 };
 return (action,user)=>new Promise((resolve,reject)=>{
  const id=String(++seq);
  const timer=setTimeout(()=>{pending.delete(id);reject(Error('A solicitação expirou'));},60000);
  pending.set(id,r=>{clearTimeout(timer);pending.delete(id);resolve(r);});
  try{bridge.postMessage(JSON.stringify({id,action,user}));}
  catch(e){clearTimeout(timer);pending.delete(id);reject(e);}
 });
}
