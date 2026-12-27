import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {spawn,spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(here,'../assets');
const chrome=[process.env.CHROME_BIN,'google-chrome','chromium','chromium-browser'].filter(Boolean).find(x=>spawnSync(x,['--version'],{timeout:5000}).status===0);
if(!chrome){console.log('Browser unavailable; UI fixture not run.');process.exit(0);}
const mock=`
(()=> {
 const live='0000ffb2-0000-1000-8000-00805f9b34fb', result='0000ffb3-0000-1000-8000-00805f9b34fb';
 const metrics={fat_percent:25,lean_percent:75,water_percent:55,skeletal_muscle_percent:39,muscle_kg:48,bone_kg:3.1,visceral_fat_index:6,bmr_kcal:1650,body_age:40,subcutaneous_fat_percent:18,protein_percent:16,fat_mass:20,left_arm_kg:2.4,right_arm_kg:2.5,trunk_kg:21,left_leg_kg:8.1,right_leg_kg:8.2,left_arm_fat_kg:0.8,right_arm_fat_kg:0.9,trunk_fat_kg:8.3,left_leg_fat_kg:2.0};
 const frame=(len,frag,p,seq)=>{let f=new Uint8Array(20);f.set([seq,len,frag]);f.set(p,3);f[19]=f.slice(3,19).reduce((s,b)=>s+b,0)&31;return Array.from(f)};
 const emit=(channel,bytes)=>BSNative.event('frame',{channel,bytes});
 let full=false;window.copyForTest=null;
 window.AndroidBridge={request(id,action,params){
  const p=JSON.parse(params);
  setTimeout(()=>{
   if(action==='calculate')BSNative.receive(id,true,{algorithm:36,standard:0,metrics});
   else if(action==='fullscreen'){full=!full;BSNative.receive(id,true,{active:full});}
   else if(action==='sharePdf'){window.pdfForTest=p;BSNative.receive(id,true,{});}
   else if(action==='copy'){window.copyForTest=p.text;BSNative.receive(id,true,{});}
   else {BSNative.receive(id,true,{});
    if(action==='subscribe'&&p.uuid===result)setTimeout(()=>emit(live,frame(10,0,[0xa1,0xb3,0x71,0x16,0x23],0)),30);
    if(action==='write'&&p.bytes[3]===0xba){
      setTimeout(()=>emit(live,frame(3,0,[0xa0,1,0],1)),50);
      setTimeout(()=>emit(live,frame(7,0,[0xa2,3,0,1,56,128,0],2)),150);
      setTimeout(()=>{
       const data=new Uint8Array(26);data.set([0xa3,37,1,56,128,0]);for(let i=0;i<10;i++){const n=300+i*10;data[6+i*2]=n>>8;data[7+i*2]=n&255}
       emit(result,frame(26,0,data.slice(0,16),3));emit(result,frame(26,1,data.slice(16),3));
      },750);
    }
   }
  },5)
 }};
})();
`;
const checks=`
const $=id=>document.getElementById(id);
const wait=async(f)=>{for(let i=0;i<120;i++){if(f())return;await new Promise(r=>setTimeout(r,30))}throw Error('Timeout')};
const assert=(test,msg)=>{if(!test)throw Error(msg)};
window.addEventListener('error',e=>{document.body.dataset.testError=e.message});
try {
 await wait(()=>$('tech').value.length>0);
 for(const [k,v] of Object.entries({age:'40',height:'175',sex:'male',mode:'normal',reference:'80'}))$(k).value=v;
 $('confirm').checked=true;$('form').requestSubmit();
 await wait(()=>document.querySelector('main.scan-active'));
 assert(document.querySelector('.scan-beam')&&getComputedStyle(document.querySelector('.scan-beam')).opacity!=='0','Scan animation absent');
 const warm=getComputedStyle(document.querySelector('#hologram .active-body'));
 assert(warm.filter.includes('sepia(1)')&&warm.maskImage.includes('linear-gradient'),'Gold scan layer absent');
 assert(getComputedStyle(document.querySelector('#hologram .art')).animationDuration==='4.6s','Scan timing wrong');
 await wait(()=>$('value-fat_percent').textContent==='25,0');
 await wait(()=>$('status').textContent==='Dados recebidos!');
 $('scan-stop').click();
 assert($('status').textContent==='Leitura concluída','Complete scan incorrectly marked interrupted');
 assert(getComputedStyle(document.querySelector('#hologram .active-body')).opacity==='0','Scan still active after result');
 assert($('value-weight').textContent==='80,00','Wrong weight');
 assert($('value-right_arm_fat_kg').textContent==='0,90 kg','Missing right arm fat');
 assert($('value-right_leg_fat_kg').textContent==='—','Missing field invented');
 assert($('segment-source').textContent.startsWith('9 de 10'),'Wrong segment count');
 assert(document.documentElement.scrollWidth<=innerWidth,'Horizontal overflow: '+innerWidth+'/'+document.documentElement.scrollWidth+' '+[...document.querySelectorAll('body *')].filter(el=>el.getBoundingClientRect().right>innerWidth+1).slice(0,10).map(el=>el.tagName+'#'+el.id+'.'+el.className).join(' '));
 $('download-result').click();assert($('report-dialog').open,'Report not opened');
 assert($('report-standard').getAttribute('aria-selected')==='true','Standard report missing');
 assert($('report-sheet').querySelectorAll('.paper-metric').length===14,'Missing report metrics');
 $('report-name').value='Aluno teste <b>'; $('report-name').dispatchEvent(new Event('input'));
 assert($('report-sheet').textContent.includes('Aluno teste <b>')&&!$('report-sheet').querySelector('b'),'Name not safely rendered');
 $('report-simple').click();assert($('report-sheet').classList.contains('paper-simple'),'Simple tab missing');
 $('share-report').click();await wait(()=>window.pdfForTest);
 assert(window.pdfForTest.layout==='simple'&&window.pdfForTest.name==='Aluno teste <b>'&&window.pdfForTest.metrics.weight.value===80,'Wrong PDF data');
 assert(!window.pdfForTest.raw_values&&!window.pdfForTest.metrics.right_leg_fat_kg,'Missing field or raw data in PDF');
 $('report-standard').click();assert(!$('report-sheet').classList.contains('paper-simple'),'Cannot switch back to standard');
 $('copy-report').click();await wait(()=>window.copyForTest!==null);
 const data=JSON.parse(window.copyForTest);
 assert(data.metrics.left_arm_fat_kg.value===.8&&!data.metrics.right_leg_fat_kg,'Wrong exported report');
 $('close-report').click();$('full').click();await wait(()=>$('full').textContent==='Sair da tela cheia');
 $('new-reading').click();await wait(()=>$('value-left_arm_fat_kg').textContent==='—');
 assert($('report-name').value==='','Name retained after reset');
 assert(!document.body.dataset.testError,document.body.dataset.testError);
 document.body.dataset.testStatus='passed';
}catch(error){document.body.dataset.testStatus='failed';document.body.dataset.testError=String(error)}
`;
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://127.0.0.1');
 if(u.pathname==='/mock.js'||u.pathname==='/check.js'){res.setHeader('Content-Type','application/javascript');return res.end(u.pathname==='/mock.js'?mock:checks)}
 const f=path.resolve(root,'.'+u.pathname);
 if(!f.startsWith(root+path.sep)||!fs.existsSync(f)){res.statusCode=404;return res.end();}
 const mime={'.html':'text/html','.mjs':'application/javascript','.js':'application/javascript','.css':'text/css','.png':'image/png'};
 res.setHeader('Content-Type',mime[path.extname(f)]||'application/octet-stream');
 if(f.endsWith('.html'))return res.end(fs.readFileSync(f,'utf8').replace('<script src="android-bridge.js">','<script src="/mock.js"></script><script src="android-bridge.js">').replace('</body>','<script type="module" src="/check.js"></script></body>'));
 res.end(fs.readFileSync(f));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
 for(const [w,h] of [[800,1280],[600,960],[500,800]]){
  const url='http://127.0.0.1:'+server.address().port+'/bodyscan-sync/bodyscan-lab.html';
  const proc=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--hide-scrollbars','--window-size='+w+','+h,'--virtual-time-budget=12000','--dump-dom',url]);
  let out='',err='';proc.stdout.on('data',d=>out+=d);proc.stderr.on('data',d=>err+=d);
  const code=await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{proc.kill();reject(Error('Browser timed out'))},35000);proc.on('close',c=>{clearTimeout(timeout);resolve(c)});proc.on('error',reject)});
  assert.equal(code,0,err);const stat=out.match(/<body[^>]*data-test-status="([^"]+)"/);assert.equal(stat?.[1],'passed',out.match(/<body[^>]*>/)?.[0]||out.slice(0,200));
  console.log(w+'×'+h+': simulated transport, 9/10 segment values, report, copy, full screen, reset and responsive width passed.');
 }
}finally{server.close();}
