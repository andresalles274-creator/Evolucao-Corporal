// BodyScan 360 keeps live readings isolated from the student record and backend during calibration.
// Only the authorized coach's presential view mounts this launcher.
const demoURL = new URL("./bodyscan-360.html?v=1.0.1", import.meta.url);
const liveURL = new URL("./bodyscan-lab.html?v=2.0.0", import.meta.url);
const imagePaths=["./bodyscan-assets/reference-hologram-idle.png","./bodyscan-assets/reference-hologram-active.png"];
async function imageData(path,signal){
  const response=await fetch(new URL(path,import.meta.url),{signal});
  if(!response.ok) throw new Error("Imagem indisponível");
  const blob=await response.blob();
  if(blob.type!=="image/png") throw new Error("Imagem inválida");
  return await new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
export function mountBodyScanLauncher(section, {active}) {
  if (!section || !active()) return;
  section.innerHTML = `<div class="pi-bodyscan-card">
    <div class="pi-bodyscan-copy"><h3>BodyScan 360 • Bioimpedância</h3><p>Leitura Bluetooth real da balança Relaxmedic.</p>
      <span class="pi-bodyscan-status">Leitura real em validação · Não salva avaliações</span></div>
    <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center"><a class="pi-bodyscan-live" href="${liveURL.href}" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:12px 16px;border-radius:10px;background:#e9c275;color:#151009;text-decoration:none;font-weight:800">Iniciar leitura Bluetooth</a><button type="button" class="pi-bodyscan-open">Demonstração</button></div><p style="width:100%;margin:0;color:#9dc8da;font-size:12px">Use o Chrome no tablet. Se abrir no aplicativo e o Bluetooth não estiver disponível, abra o link no Chrome.</p>
  </div>`;
  const launch = section.querySelector(".pi-bodyscan-open");
  section.querySelector(".pi-bodyscan-live").addEventListener("click", event => { if(!active()) event.preventDefault(); });
  launch.addEventListener("click", () => {
    if (!active() || section.querySelector("dialog")) return;
    const dialog = document.createElement("dialog");
    dialog.className = "pi-bodyscan-dialog";
    dialog.setAttribute("aria-label", "BodyScan 360 — apresentação demonstrativa");
    dialog.innerHTML = `<div class="pi-bodyscan-toolbar">
      <button type="button" class="pi-bodyscan-back">Voltar à avaliação</button>
      <span>DEMONSTRAÇÃO · SEM CONEXÃO</span>
    </div>
    <div class="pi-bodyscan-load" role="status" aria-live="polite">Carregando BodyScan 360…</div>
    <iframe class="pi-bodyscan-frame" title="BodyScan 360 — dados ilustrativos" sandbox="allow-scripts allow-modals" allow="fullscreen" referrerpolicy="no-referrer" allowfullscreen hidden></iframe>`;
    const back = dialog.querySelector(".pi-bodyscan-back");
    const status = dialog.querySelector(".pi-bodyscan-load");
    const frame = dialog.querySelector("iframe");
    const controller = new AbortController();
    // A mensagem controla somente a aparência da apresentação. Nunca recebe
    // informações de aluno nem comandos de persistência.
    window.addEventListener("message",event=>{
      if(!dialog.isConnected || !active() || event.source!==frame.contentWindow) return;
      if(event.data?.type==="ec-bodyscan-immersive" && typeof event.data.reading==="boolean"){
        dialog.classList.toggle("pi-bodyscan-immersive",event.data.reading);
      }
    },{signal:controller.signal});
    let cleaned=false;
    const observer=new MutationObserver(()=>{if(!dialog.isConnected)cleanup();});
    const cleanup = () => {
      if(cleaned)return;
      cleaned=true;
      observer.disconnect();
      controller.abort();
      dialog.remove();
      if (launch.isConnected && active()) launch.focus({preventScroll:true});
    };
    function close(){
      if(document.fullscreenElement === frame) void document.exitFullscreen?.().catch(()=>{});
      if(dialog.open && typeof dialog.close==="function") dialog.close();
      cleanup();
    }
    back.addEventListener("click",close);
    dialog.addEventListener("cancel",e=>{e.preventDefault();close()});
    dialog.addEventListener("close",cleanup,{once:true});
    section.append(dialog);
    observer.observe(document.body,{childList:true,subtree:true});
    if(typeof dialog.showModal==="function") dialog.showModal();
    else dialog.setAttribute("open","");
    back.focus();
    // srcdoc keeps the prototype styling independent even on hosting platforms
    // with X-Frame-Options: DENY. The sandbox receives no same-origin access.
    void (async()=>{
      try{
        const response=await fetch(demoURL,{signal:controller.signal,cache:"no-cache"});
        if(!response.ok) throw new Error("Arquivo indisponível");
        let markup=await response.text();
        if(!markup.includes('id="scanner"')||!markup.includes('Modo demonstração')) throw new Error("Arquivo inválido");
        // Opaque sandbox origins may not be allowed to fetch relative assets.
        // Load the two approved images in the parent and embed only their bytes.
        const images=await Promise.all(imagePaths.map(path=>imageData(path,controller.signal)));
        for(let i=0;i<imagePaths.length;i++) markup=markup.split(imagePaths[i]).join(images[i]);
        if(!dialog.isConnected || !active() || controller.signal.aborted) return;
        frame.srcdoc=markup;
        frame.hidden=false;
        status.hidden=true;
      }catch(error){
        if(controller.signal.aborted||!dialog.isConnected) return;
        status.textContent="Não foi possível carregar a apresentação. Volte à avaliação e tente novamente.";
      }
    })();
  });
}
