const BUCKET="diet-meal-images";
const TYPES={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};

export function createMealImageEditor({db,authorized,getMeal,onSaved,notify}){
 let controller,dialog,timer,busy=false;
 const cancelHold=()=>{clearTimeout(timer);timer=null;};
 const close=()=>{if(dialog){dialog.remove();dialog=null;}};

 async function save(mealId,blockIndex,file){
  const coachId=authorized(),meal=getMeal(mealId);
  if(!coachId||!meal||busy)return;
  if(!file?.size||!TYPES[file.type]||file.size>10*1024*1024){
   notify("Escolha uma imagem JPG, PNG ou WebP de até 10 MB.",true);return;
  }
  busy=true;
  const menu=dialog,status=menu?.querySelector('[role="status"]');
  menu?.querySelectorAll("button,input").forEach(el=>el.disabled=true);
  if(status)status.textContent="Salvando imagem…";
  const path=coachId+"/"+mealId+"/"+crypto.randomUUID()+"."+TYPES[file.type];
  const oldPath=meal.image_overrides?.[blockIndex];
  let uploaded=false,saved=false;
  try{
   const up=await db.storage.from(BUCKET).upload(path,file,{contentType:file.type,upsert:false,cacheControl:"3600"});
   if(up.error)throw Error("Não foi possível enviar a imagem. Tente novamente.");
   uploaded=true;
   if(authorized()!==coachId)throw Error("A sessão mudou. Entre novamente como coach.");
   const result=await db.from("diet_meal_images").upsert({meal_id:mealId,block_index:blockIndex,object_path:path,updated_at:new Date().toISOString()},{onConflict:"meal_id,block_index"}).select("meal_id,block_index,object_path").single();
   if(result.error||!result.data)throw Error("Não foi possível salvar. A imagem anterior foi mantida.");
   saved=true;
   if(dialog===menu)close();
   onSaved(result.data);
   notify("Imagem da refeição atualizada para o aluno.");
   // Storage refuses to delete any image still referenced by a meal.
   if(oldPath&&oldPath!==path)await db.storage.from(BUCKET).remove([oldPath]).catch(()=>{});
  }catch(error){
   if(uploaded&&!saved)await db.storage.from(BUCKET).remove([path]).catch(()=>{});
   if(status?.isConnected)status.textContent=error.message;
   notify(error.message||"Não foi possível trocar a imagem.",true);
  }finally{
   busy=false;
   menu?.querySelectorAll("button,input").forEach(el=>el.disabled=false);
  }
 }

 function open(image){
  const mealId=image.dataset.mealImage,blockIndex=Number(image.dataset.mealBlock);
  if(!authorized()||!getMeal(mealId)||busy||dialog||!image.isConnected)return;
  if(!Number.isInteger(blockIndex)||blockIndex<0||blockIndex>64)return;
  dialog=document.createElement("dialog");dialog.className="meal-image-menu";
  dialog.setAttribute("aria-labelledby","meal-image-menu-title");
  dialog.innerHTML='<h2 id="meal-image-menu-title">Imagem da refeição</h2><button type="button" class="btn btn-primary btn-full" data-pick>Trocar imagem</button><input type="file" accept="image/jpeg,image/png,image/webp" hidden><p role="status" aria-live="polite"></p><button type="button" class="btn btn-ghost btn-full" data-cancel>Cancelar</button>';
  const menu=dialog,input=menu.querySelector("input");
  menu.querySelector("[data-pick]").onclick=()=>{if(authorized())input.click();else close();};
  input.onchange=()=>{const file=input.files?.[0];input.value="";if(file)void save(mealId,blockIndex,file);};
  menu.querySelector("[data-cancel]").onclick=()=>{if(!busy)close();};
  menu.addEventListener("cancel",e=>{e.preventDefault();if(!busy)close();});
  document.body.append(menu);menu.showModal();
 }

 function mount(root){
  controller?.abort();cancelHold();close();
  controller=new AbortController();
  if(!authorized())return;
  const options={signal:controller.signal};
  root.querySelectorAll("img[data-meal-image]").forEach(image=>{
   let start;
   image.draggable=false;
   image.addEventListener("pointerdown",e=>{
    cancelHold();
    if(!authorized()||!e.isPrimary||e.button!==0||busy)return;
    start={x:e.clientX,y:e.clientY};
    timer=setTimeout(()=>{timer=null;open(image);},650);
   },options);
   image.addEventListener("pointermove",e=>{if(start&&Math.hypot(e.clientX-start.x,e.clientY-start.y)>12)cancelHold();},options);
   for(const event of ["pointerup","pointercancel","pointerleave","dragstart"])image.addEventListener(event,cancelHold,options);
   image.addEventListener("contextmenu",e=>{e.preventDefault();cancelHold();open(image);},options);
   image.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "||e.key==="ContextMenu"||(e.shiftKey&&e.key==="F10")){e.preventDefault();open(image);}},options);
  });
  window.addEventListener("scroll",cancelHold,{...options,capture:true,passive:true});
 }
 return {mount};
}
