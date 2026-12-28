// Hosted checkout keeps card data outside Evolução Corporal.
const money=x=>Number(x).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
const labels={none:"Não contratado",creating:"Criação em conferência",pending:"Aguardando adesão",authorized:"Ativa",paused:"Pausada",cancelled:"Cancelada"};
export async function mountRecurring(host,db,target,onChange){
 if(!host)return;
 const invoke=async(action,extra={})=>{
  const {data,error}=await db.functions.invoke("mercadopago-subscriptions",{body:{action,targetStudent:target,...extra}});
  if(error||!data||data.error)throw Error("Operação não concluída. Confira o vencimento ou a assinatura e tente consultar a situação.");
  return data;
 };
 const el=(tag,text)=>{const x=document.createElement(tag);if(text)x.textContent=text;return x;};
 const message=el("p","Consultando mensalidade…");message.setAttribute("role","status");
 const content=el("div");host.replaceChildren(el("h2","Mensalidade automática"),message,content);
 const btn=(label,fn)=>{const b=el("button",label);b.type="button";b.className="btn btn-primary btn-full";b.onclick=async()=>{b.disabled=true;try{await fn();}catch(e){message.textContent=e.message;}finally{b.disabled=false;}};return b;};
 const go=href=>{const u=new URL(href);if(u.protocol!=="https:"||!["www.mercadopago.com.br","www.mercadopago.com"].includes(u.hostname)||u.port||u.username||u.password)throw Error("Endereço inválido.");location.assign(u.href);};
 function draw(s){
  if(!host.isConnected)return;
  content.replaceChildren();
  message.textContent=(s.amount?money(s.amount)+" por mês • ":"")+(labels[s.subscription]||"Indisponível")+(s.cycle?" • "+s.payment:"");
  if(!s.enabled&&s.subscription==="none"){host.hidden=true;return;}
  if(!s.eligible&&s.subscription==="none"){if(!s.coach){host.hidden=true;return;} content.append(el("p","Disponível inicialmente para planos mensais com vencimento entre os dias 1 e 28."));return;}
  if(s.billing_day)content.append(el("p","Vencimento: dia "+s.billing_day+"."));
  const active=["creating","pending","authorized","paused"].includes(s.subscription);
  if(s.coach&&!active&&s.enabled){
   const label=el("label","Valor mensal (R$)");const price=el("input");price.type="number";price.min="1";price.max="10000";price.step="0.01";price.value=String(s.offer?.amount??129.90);label.append(price);
   content.append(label,btn(s.offer?.enabled?"Atualizar oferta":"Disponibilizar assinatura",async()=>{
    if(!price.checkValidity()||!price.value)throw Error("Informe um valor válido.");
    if(!confirm("Disponibilizar mensalidade de "+money(price.value)+" para este aluno? A adesão e a autorização são feitas pelo aluno."))return;
    draw(await invoke("offer",{enabled:true,amount:Number(price.value)}));onChange?.();
   }));
   if(s.offer?.enabled)content.append(btn("Retirar oferta",async()=>{draw(await invoke("offer",{enabled:false}));onChange?.();}));
  }
  if(!s.coach&&!active&&!s.offer?.enabled){host.hidden=true;return;}
  host.hidden=false;
  if(!s.coach&&s.checkout)content.append(btn("Continuar no Mercado Pago",()=>go(s.checkout)));
  if(!s.coach&&s.canCreate){
   const check=el("input");check.type="checkbox";
   const label=el("label");label.append(check,document.createTextNode(" Autorizo "+money(s.offer.amount)+" por mês, com renovação automática no dia "+s.offer.billing_day+". Posso cancelar cobranças futuras."));
   content.append(label,btn("Autorizar no Mercado Pago",async()=>{if(!check.checked)throw Error("Confirme a autorização primeiro.");const x=await invoke("create",{consent:true,version:s.offer.version,amount:Number(s.offer.amount)});go(x.checkout);}));
  }else if(!s.coach&&!active&&s.offer?.enabled)content.append(el("p","Adesão disponível no dia do vencimento, se esta mensalidade ainda não estiver paga."));
  if(active)content.append(el("p","Enquanto a assinatura estiver ativa ou pendente, não registre outro pagamento para a mesma mensalidade."));
  if(s.subscription==="creating")content.append(el("p","Contratação em conferência. Não tente criar outra; fale com o coach."),btn("Conferir contratação",async()=>{draw(await invoke("refresh"));onChange?.();}));
  if(["pending","authorized","paused"].includes(s.subscription)){
   content.append(btn("Cancelar assinatura",async()=>{if(!confirm("Cancelar as próximas cobranças automáticas? Pagamentos anteriores não serão estornados automaticamente."))return;draw(await invoke("cancel",{confirm:true}));onChange?.();}));
   content.append(btn("Atualizar situação",async()=>{draw(await invoke("refresh"));onChange?.();}));
  }
  if(s.history?.length){const list=el("ul");for(const i of s.history)list.append(el("li",i.cycle_due.split("-").reverse().join("/")+" • "+money(i.amount)+" • "+(i.status==="paid"?"Pago":"Não pago")));content.append(el("h3","Histórico de cobranças"),list);}
 }
 try{draw(await invoke("status"));}catch{if(target)message.textContent="Recorrência indisponível. Os pagamentos manuais continuam disponíveis para alunos sem assinatura.";else host.hidden=true;}
}
