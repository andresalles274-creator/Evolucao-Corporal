/* Restricted local WebView transport for the existing BodyScan panel. */
(() => {
 let serial=0,device=null;
 const pending=new Map();
 function rpc(action,params={}) {
   return new Promise((resolve,reject)=>{
     const id=++serial;
     const timer=setTimeout(()=>{pending.delete(id);reject(new Error('Tempo de comunicação excedido'))},action==='scan'?18000:action==='calculate'?35000:12000);
     pending.set(id,{resolve,reject,timer});
     AndroidBridge.request(id,action,JSON.stringify(params));
   });
 }
 window.BSNative= {
   calculate:v=>rpc('calculate',v),
   integrationContext:()=>rpc('integrationContext'),
   returnIntegration:v=>rpc('returnIntegration',v),
   copy:v=>rpc('copy',{text:v}),
   fullscreen:()=>rpc('fullscreen'),
   sharePdf:v=>rpc('sharePdf',v),
   receive(id,success,value){const p=pending.get(id);if(!p)return;pending.delete(id);clearTimeout(p.timer);success?p.resolve(value):p.reject(new Error(value));},
   event(type,data){
     if(!device)return;
     if(type==='disconnect'){device.gatt.connected=false;device.dispatchEvent(new Event('gattserverdisconnected'));return}
     if(type==='frame'){const c=device.chars.get(data.channel);if(c){const bytes=Uint8Array.from(data.bytes);c.value=new DataView(bytes.buffer);c.dispatchEvent(new Event('characteristicvaluechanged'));}}
   }
 };
 class Char extends EventTarget{
   constructor(uuid){super();this.uuid=uuid;this.properties={write:uuid.includes('ffb1')};}
   async startNotifications(){await rpc('subscribe',{uuid:this.uuid});return this;}
   async writeValueWithResponse(bytes){await rpc('write',{bytes:Array.from(bytes)});}
 }
 class Device extends EventTarget{
   constructor(){super();this.chars=new Map();const d=this;this.gatt={connected:false,async connect(){await rpc('connect');this.connected=true;return this;},async getPrimaryService(){return {async getCharacteristic(uuid){if(!d.chars.has(uuid))d.chars.set(uuid,new Char(uuid));return d.chars.get(uuid)}}},disconnect(){this.connected=false;void rpc('disconnect').catch(()=>{});}};}
 }
 Object.defineProperty(navigator,'bluetooth',{configurable:true,value:{async requestDevice(){await rpc('scan');device=new Device();return device;}}});
})();
