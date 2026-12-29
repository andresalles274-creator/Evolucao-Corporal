const CACHE="evolucao-corporal-v12.14-native-pilot";
const STATIC=["./integrations/push/ui.mjs?v=2","./integrations/native-push/ui.mjs?v=1","./integrations/notifications/ui.mjs?v=3","./integrations/notifications/ui.css?v=3","./student-workspace.css?v=1.1.0","./student-workspace.mjs?v=1.1.0","./coach-professional-theme.css?v=1.0.0","./bodyscan-records.mjs?v=1.0.4","./bodyscan-records.css?v=1.0.2","./bodyscan-360.html?v=1.0.1","./bodyscan-assets/reference-hologram-idle.png","./bodyscan-assets/reference-hologram-active.png","./adipometry.js?v=1.2.1","./adipometry.css?v=1.1.2","./adipometry-assets/front.png","./adipometry-assets/back.png","./adipometry-assets/lateral.png","./adipometry-assets/male-front.webp?v=3d2","./adipometry-assets/male-back.webp?v=3d2","./adipometry-assets/male-lateral.webp?v=3d2","./adipometry-assets/female-front.webp?v=3d2","./adipometry-assets/female-back.webp?v=3d2","./adipometry-assets/female-lateral.webp?v=3d2","./dashboard-pages.js?v=1.0.0","./dashboard-pages.css?v=1.0.0","./app-navigation.js?v=1.0.0","./media-hold.js?v=1.0.0","./meal-image-editor.js?v=1.0.0","./device-access.js?v=1.0.0","./exercise-video.js?v=1.0.1","./media-library.js?v=1.3.0","./media-library.css?v=1.0.0","./cadastro.html","./cadastro.js?v=1.1.0","./student-registration.js?v=1.1.0","./intake-fields.js?v=1.0.0","./student-registration.css?v=1.0.0","./clinical-panel.js?v=1.1.1","./clinical-panel.css?v=1.1.0","./","./index.html","./styles.css?v=10.8.0","./payment-lock.css?v=1.0.0","./payment-notice.css?v=1.0.0","./payment-notice.svg","./theme-v11.css?v=11.11.3","./app.js?v=10.25.19","./integrations/mercadopago-live/ui.mjs?v=1","./presential-intake.js?v=1.3.3","./presential-intake.css?v=1.0.5","./exercise-media.css?v=10.20.0","./training-checkins.css?v=1.0.0","./theme-black-red.css?v=1.2.4","./billing-v11.js?v=11.1.1","./ui-neon-v11.js?v=11.14.1","./config.js","./chat-v1.js?v=1.0.8","./daily-checkin.js?v=1.0.5","./featured-exercise.js?v=10.21.0","./brand-background.jpg","./coach-a-neon.svg","./icon.svg","./coach-gym-neon.svg"];

self.addEventListener("install",event=>{
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE).then(cache=>cache.addAll(STATIC)).catch(()=>{})
  );
});

self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys()){
      if(key!==CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch",event=>{
  const req=event.request;
  const url=new URL(req.url);

  // Preserve native byte-range requests; caching a partial response can break playback.
  if(req.destination==="video"||req.destination==="audio"||req.headers.has("range"))return;

  if(url.origin!==self.location.origin) return;

  // A transient image failure must not become a persistently cached 404.
  if(url.pathname.includes("/adipometry-assets/")&&url.searchParams.get("v")==="3d2"){
    event.respondWith(caches.match(req).then(cached=>cached||fetch(req,{cache:"no-store"}).then(res=>{
      if(res.ok){const copy=res.clone();caches.open(CACHE).then(c=>c.put(req,copy)).catch(()=>{});}
      return res;
    })));
    return;
  }

  // Isolated UI fixtures and BLE lab must never be cached as the production app index.
  if(url.pathname.endsWith("/tests/adipometry-preview.html")||url.pathname.endsWith("/tests/presential-link-preview.html"))return;
  if(url.pathname.endsWith("/bodyscan-lab.html")||url.pathname.endsWith("/bodyscan-lab.mjs")||url.pathname.endsWith("/bodyscan-capture.html")||url.pathname.endsWith("/bodyscan-capture.mjs"))return;

  if(url.pathname.endsWith('/cadastro.html')){
    // Registration must never fall back to the application's login HTML.
    if(req.mode==='navigate')event.respondWith(fetch(req,{cache:'no-store'}).catch(()=>new Response('<html lang="pt-BR"><meta charset="utf-8"><h1>Conecte-se para preencher seu cadastro</h1><p>Verifique a conexão e atualize esta página.</p></html>',{headers:{'Content-Type':'text/html; charset=utf-8'}})));
    return;
  }
  if(url.pathname.endsWith("/bodyscan-360.html")&&req.mode==="navigate"){
    // The demo is a separate, data-free document. Never cache it as app index.
    event.respondWith(fetch(req,{cache:"no-store"}).catch(async()=>await caches.match("./bodyscan-360.html?v=1.0.1")||new Response("BodyScan 360 indisponível offline.",{status:503})));
    return;
  }
  if(req.mode==="navigate"){
    event.respondWith(
      fetch(req,{cache:"no-store"})
        .then(res=>{
          const copy=res.clone();
          caches.open(CACHE).then(c=>c.put("./index.html",copy)).catch(()=>{});
          return res;
        })
        .catch(()=>caches.match("./index.html"))
    );
    return;
  }

  const isCore =
    url.pathname.includes('/integrations/notifications/') ||
    url.pathname.includes('/integrations/push/') || url.pathname.includes('/integrations/native-push/') ||
    url.pathname.endsWith("/student-workspace.css") ||
    url.pathname.endsWith("/student-workspace.mjs") ||
    url.pathname.endsWith("/coach-professional-theme.css") ||
    url.pathname.endsWith("/bodyscan-records.mjs") ||
    url.pathname.endsWith("/bodyscan-records.css") ||
    url.pathname.endsWith("/bodyscan-launch.js") ||
    url.pathname.endsWith("/bodyscan-360.html") ||
    url.pathname.endsWith("/adipometry.js") ||
    url.pathname.endsWith("/adipometry.css") ||
    url.pathname.endsWith("/media-library.js") ||
    url.pathname.endsWith("/media-library.css") ||
    url.pathname.endsWith("/cadastro.js") ||
    url.pathname.endsWith("/student-registration.js") ||
    url.pathname.endsWith("/student-registration.css") ||
    url.pathname.endsWith("/intake-fields.js") ||
    url.pathname.endsWith("/clinical-panel.js") ||
    url.pathname.endsWith("/clinical-panel.css") ||
    url.pathname.endsWith("/app.js") ||
    url.pathname.endsWith("/integrations/mercadopago-live/ui.mjs") ||
    url.pathname.endsWith("/meal-image-editor.js") ||
    url.pathname.endsWith("/media-hold.js") ||
    url.pathname.endsWith("/app-navigation.js") ||
    url.pathname.endsWith("/dashboard-pages.js") ||
    url.pathname.endsWith("/dashboard-pages.css") ||
    url.pathname.endsWith("/device-access.js") ||
    url.pathname.endsWith("/exercise-video.js") ||
    url.pathname.endsWith("/presential-intake.js") ||
    url.pathname.endsWith("/presential-intake.css") ||
    url.pathname.endsWith("/theme-black-red.css") ||
    url.pathname.endsWith("/training-checkins.css") ||
    url.pathname.endsWith("/exercise-media.css") ||
    url.pathname.endsWith("/ui-neon-v11.js") ||
    url.pathname.endsWith("/chat-v1.js") ||
    url.pathname.endsWith("/daily-checkin.js") ||
    url.pathname.endsWith("/featured-exercise.js") ||
    url.pathname.endsWith("/styles.css") ||
    url.pathname.endsWith("/payment-lock.css") ||
    url.pathname.endsWith("/payment-notice.css") ||
    url.pathname.endsWith("/payment-notice.svg") ||
    url.pathname.endsWith("/theme-v11.css") ||
    url.pathname.endsWith("/billing-v11.js") ||
    url.pathname.endsWith("/config.js") ||
    url.pathname.endsWith("/manifest.webmanifest") ||
    url.pathname.endsWith("/icon.svg");

  if(isCore){
    event.respondWith(
      fetch(req,{cache:"no-store"})
        .then(res=>{
          const copy=res.clone();
          caches.open(CACHE).then(c=>c.put(req,copy)).catch(()=>{});
          return res;
        })
        .catch(()=>caches.match(req))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(cached=>cached||fetch(req).then(res=>{
      const copy=res.clone();
      caches.open(CACHE).then(c=>c.put(req,copy)).catch(()=>{});
      return res;
    }))
  );
});

self.addEventListener("push",event=>{
  let data={};try{data=event.data?.json()||{};}catch{}
  const title=typeof data.title==="string"?data.title.slice(0,100):"Evolução Corporal";
  const body=typeof data.body==="string"?data.body.slice(0,240):"Você recebeu um novo aviso.";
  const id=typeof data.id==="string"?data.id:"new";
  event.waitUntil(self.registration.showNotification(title,{
    body,tag:"ec-"+id,icon:new URL("./icon-192.png",self.registration.scope).href,
    badge:new URL("./icon-192.png",self.registration.scope).href,
    vibrate:[180,80,180],data:{url:self.registration.scope},renotify:false
  }));
});
self.addEventListener("notificationclick",event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const scope=self.registration.scope;
  const windows=await self.clients.matchAll({type:"window",includeUncontrolled:true});
  for(const client of windows)if(client.url.startsWith(scope)&&"focus" in client){await client.focus();return;}
  await self.clients.openWindow(scope);
 })());
});

