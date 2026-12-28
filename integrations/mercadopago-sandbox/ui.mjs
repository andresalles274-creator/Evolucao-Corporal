// Componente de homologação. Montar apenas na cópia de teste da aplicação.
export async function mountMercadoPagoSandbox(host, supabase, targetStudent=null) {
 if(!host)return;
 const invoke=async(action,extra={})=>{
   const {data,error}=await supabase.functions.invoke("mercadopago-sandbox",{body:{action,targetStudent,...extra}});
   if(error||!data||data.error)throw new Error("Não foi possível concluir a operação de teste.");
   return data;
 };
 const btn=(label,fn)=>{const b=document.createElement("button");b.type="button";b.className="btn btn-primary btn-full";b.textContent=label;b.addEventListener("click",async()=>{b.disabled=true;try{await fn();}catch(e){message.textContent=e.message;}finally{b.disabled=false;}});return b;};
 const title=document.createElement("h2");title.textContent="Mensalidade automática (TESTE)";
 const message=document.createElement("p");message.setAttribute("role","status");message.textContent="Carregando…";
 host.replaceChildren(title,message);host.classList.add("card");
 const body=document.createElement("div");host.append(body);
 const link=href=>{
   const u=new URL(href);if(u.protocol!=="https:"||!["www.mercadopago.com.br","www.mercadopago.com"].includes(u.hostname))throw Error("Checkout inválido");
   location.assign(u.href);
 };
 async function render(){
   const s=await invoke("status");body.replaceChildren();
   message.textContent="Homologação • R$ 129,90/mês • "+s.payment+" • Assinatura: "+s.subscription;
   if(s.billingDay){const p=document.createElement("p");p.textContent="Vencimento: dia "+s.billingDay;body.append(p);}
   if(s.checkout){body.append(btn("Continuar contratação no Mercado Pago",()=>link(s.checkout)));}
   if(s.canManage&&(s.subscription==="none"||s.subscription==="cancelled")){
     const consent=document.createElement("input");consent.type="checkbox";
     const label=document.createElement("label");label.append(consent,document.createTextNode(" Autorizo a cobrança mensal de teste de R$ 129,90; posso cancelar a assinatura."));
     body.append(label,btn("Cadastrar cartão de teste",async()=>{if(!consent.checked)throw Error("Confirme a autorização primeiro.");const x=await invoke("create",{consent:true});link(x.checkout);}));
   }
   if(s.canManage&&["pending","authorized","paused"].includes(s.subscription)){
     body.append(btn("Cancelar assinatura de teste",async()=>{if(confirm("Cancelar as próximas cobranças de teste?")){await invoke("cancel",{confirm:true});await render();}}));
   }
   const list=document.createElement("ul");for(const p of s.history||[]){const li=document.createElement("li");li.textContent=p.due_date+" • "+p.provider_status+" • "+(p.status==="paid"?"Pago":"Não pago");list.append(li);}body.append(list,btn("Atualizar situação",async()=>{await invoke("refresh");await render();}));
 }
 try{await render();}catch(e){message.textContent=e.message;}
}

