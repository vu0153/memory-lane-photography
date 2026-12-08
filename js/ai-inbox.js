/* Memory Lane Admin AI Inbox: owner review, approval, then send from the owner's own Gmail.
 * The server never sends email. Approval locks the content; the Gmail window is built from
 * the content the server returns for the approved record, not from the editable form. */
(function(){
"use strict";
const panel=document.getElementById("aiInboxPanel");
if(!panel)return;
const $=id=>document.getElementById(id);
const refresh=$("aiInboxRefresh"),queue=$("aiInboxQueue"),form=$("aiQuoteDraftForm"),status=$("aiInboxMessage");
const customer=$("aiQuoteCustomer"),context=$("aiQuoteContext"),price=$("aiQuotePrice"),subject=$("aiQuoteSubject"),body=$("aiQuoteBody");
const save=$("aiQuoteDraftSave"),approve=$("aiQuoteApprove"),openGmail=$("aiQuoteOpenGmail"),markSent=$("aiQuoteMarkSent");
const styleSel=$("aiQuoteStyle");
const service=$("aiQuoteService"),duration=$("aiQuoteDuration"),images=$("aiQuoteImages"),extras=$("aiQuoteExtras"),compose=$("aiQuoteCompose");
const reopen=$("aiQuoteReopen"),cancel=$("aiQuoteCancel"),stateNote=$("aiQuoteStateNote"),fallback=$("aiQuoteGmailFallback");
let quotes=[],selected=null;
const LABELS={pending_review:"new",reviewing:"draft",approved:"approved, not sent yet",sent:"quote sent",negotiating:"AI following up with customer",needs_owner:"needs you",booking_drafted:"booking confirmation drafted in Gmail",booked:"booked",lost:"lost",cancelled:"cancelled"};
const NOTES={
 pending_review:"Write the price and email, then save the draft.",
 reviewing:"Draft saved. Approving locks the content and opens it in Gmail for you to send.",
 approved:"Approved. Nothing is sent until you press Send in Gmail. Come back and press \"I've sent it\" afterwards.",
 sent:"Quote sent. The AI follows up on the customer's reply automatically: booking confirmation if they accept, a follow-up question otherwise.",
 negotiating:"The AI is following up with the customer by email. Check the Gmail thread for the conversation.",
 needs_owner:"The customer needs your reply (price request, complaint or something the AI won't decide). Reply from Gmail.",
 booked:"Booked. Booking Confirmation and PDF were sent automatically and a calendar hold was added.",
 lost:"Closed as lost.",
 booking_drafted:"Booking Confirmation is waiting in your Gmail drafts. Check it and press Send.",
 cancelled:"Cancelled. This record is closed."
};
const actionMessage=$("aiQuoteActionMessage");
function report(message){status.textContent=message;}
// Feedback for the buttons, shown right under them so it can't be missed.
function notice(message,ok=false){
 report(message);
 if(!actionMessage)return;
 actionMessage.textContent=message;actionMessage.classList.toggle("ok",ok);actionMessage.hidden=!message;
 if(!ok)actionMessage.scrollIntoView({block:"nearest",behavior:"smooth"});
}
async function request(method,payload){
 const {data}=await supabaseClient.auth.getSession();
 if(!data.session)throw Error("Please sign in to Memory Lane Admin.");
 const response=await fetch("/api/ai/admin/quotes",{
  method,headers:{Authorization:"Bearer "+data.session.access_token,"Accept":"application/json",
   ...(method!=="GET"?{"Content-Type":"application/json"}:{})},
  ...(payload?{body:JSON.stringify(payload)}:{})});
 const value=await response.json();
 if(!response.ok)throw Error(value.error||"Unable to load AI requests.");
 return value;
}
function gmailUrl(q){
 return "https://mail.google.com/mail/?view=cm&fs=1&to="+encodeURIComponent(q.email)+
  "&su="+encodeURIComponent(q.email_subject||"")+"&body="+encodeURIComponent(q.email_body||"");
}
// Open the tab synchronously inside the click so popup blockers allow it, then point it at Gmail.
function openCompose(win,q){
 const url=gmailUrl(q);
 if(win&&!win.closed){win.opener=null;win.location.href=url;fallback.hidden=true;return;}
 fallback.textContent="";const a=document.createElement("a");
 a.href=url;a.target="_blank";a.rel="noopener";a.textContent="Your browser blocked the Gmail window. Open the email in Gmail.";
 fallback.append(a);fallback.hidden=false;
}
function render(){
 const st=selected.status,editable=st==="pending_review"||st==="reviewing",open=editable||st==="approved";
 for(const el of [price,subject,body,service,images,extras])el.readOnly=!editable;
 duration.disabled=!editable;if(styleSel)styleSel.disabled=!editable;
 compose.hidden=!editable;
 save.hidden=!editable;approve.hidden=st!=="reviewing";
 openGmail.hidden=markSent.hidden=reopen.hidden=st!=="approved";cancel.hidden=!open;
 stateNote.textContent=NOTES[st]||"";fallback.hidden=true;
}
function showQuote(id){
 selected=quotes.find(q=>q.id===id)||null;
 for(const item of queue.querySelectorAll(".ai-inbox-item"))item.classList.toggle("active",item.dataset.id===id);
 form.hidden=!selected;
 if(!selected)return;
 customer.textContent=selected.email+" · "+(LABELS[selected.status]||selected.status);
 context.textContent=selected.context_excerpt||"No additional context.";
 price.value=selected.quoted_price_aud==null?"":selected.quoted_price_aud;
 const pkg=selected.package||{};
 service.value=pkg.service_label||"";
 const dur=pkg.duration||"1 hour";
 if(![...duration.options].some(o=>o.value===dur)){const o=document.createElement("option");o.textContent=dur;duration.appendChild(o);}
 duration.value=dur;
 if(styleSel)styleSel.value=pkg.style_key||pkg.details?.style_key||"";images.value=pkg.images||25;extras.value=pkg.extras||"";
 subject.value=selected.email_subject||"Your Memory Lane Photo Studio quote";
 body.value=selected.email_body||"Hi,\n\nThanks for your enquiry. Your quote for [session type] is $[price], which includes [what's included].\n\n[Next step, e.g. reply to this email to lock in a date.]\n\nKind regards,\nRicky\nMemory Lane Photo Studio";
 render();
 if(actionMessage&&actionMessage.dataset.for!==selected.id){actionMessage.hidden=true;actionMessage.dataset.for=selected.id;}
}
async function load(){
 report("Loading quote requests...");refresh.disabled=true;
 try{
  const result=await request("GET");
  quotes=result.quotes||[];queue.textContent="";badge(quotes);
  if(!quotes.length){const p=document.createElement("p");p.className="ai-inbox-info";p.textContent="No quote requests yet.";queue.appendChild(p);}
  for(const q of quotes){
   const button=document.createElement("button");button.type="button";button.className="ai-inbox-item";
   button.dataset.id=q.id;
   const title=document.createElement("strong");title.textContent=q.email;
   const small=document.createElement("small");small.textContent=(LABELS[q.status]||q.status)+" · "+new Date(q.created_at).toLocaleDateString("en-AU");
   button.append(title,small);button.addEventListener("click",()=>showQuote(q.id));queue.appendChild(button);
  }
  if(selected&&quotes.some(q=>q.id===selected.id))showQuote(selected.id);
  else if(quotes.length)showQuote(quotes[0].id);else {selected=null;form.hidden=true;}
  report("Quote requests: "+quotes.length);
 }catch(error){report(error.message);form.hidden=true;}
 finally{refresh.disabled=false;}
}
async function act(button,action,message,afterwards){
 if(!selected)return;
 button.disabled=true;report(message);
 try{const result=await request("PATCH",{id:selected.id,action});await load();if(afterwards)afterwards(result);}
 catch(error){notice(error.message);}
 finally{button.disabled=false;}
}
refresh.addEventListener("click",load);
form.addEventListener("submit",async e=>{
 e.preventDefault();if(!selected)return;
 save.disabled=true;report("Saving draft...");
 try{
  await request("PATCH",{id:selected.id,status:"reviewing",quoted_price_aud:price.value,
   email_subject:subject.value,email_body:body.value,
   package:{service_label:service.value,duration:duration.value,images:Number(images.value),extras:extras.value,style_key:styleSel?styleSel.value:""}});
  await load();notice("Draft saved. Nothing has been sent.",true);
 }catch(error){notice(error.message);}
 finally{save.disabled=false;}
});
approve.addEventListener("click",()=>{
 if(!selected)return;
 const amount=String(selected.quoted_price_aud??"").replace(/\.0+$/,"");
 if(body.value!==(selected.email_body||"")||subject.value!==(selected.email_subject||"")||String(price.value)!==String(selected.quoted_price_aud??""))
  return notice("You have unsaved changes. Press Save draft first.");
 if(amount&&!body.value.replace(/,/g,"").includes(amount))
  return notice("The email doesn't mention the price $"+amount+". Add it to the email, press Save draft, then approve.");
 if(/\[[^\]]+\]/.test(body.value))return notice("The email still has text in [square brackets]. Replace it, press Save draft, then approve.");
 const win=window.open("about:blank","_blank");
 approve.disabled=true;notice("Approving...",true);
 request("PATCH",{id:selected.id,action:"approve"})
  .then(async result=>{await load();openCompose(win,result);notice("Approved. Check the email in Gmail and press Send.",true);})
  .catch(error=>{if(win&&!win.closed)win.close();notice(error.message);})
  .finally(()=>{approve.disabled=false;});
});
compose.addEventListener("click",async()=>{
 if(!selected)return;
 if(body.value!==(selected.email_body||"")&&!window.confirm("Replace the current email text with a new AI draft?"))return;
 compose.disabled=true;notice("Reading the conversation and drafting your quote...",true);
 try{
  const {data}=await supabaseClient.auth.getSession();
  if(!data.session)throw Error("Please sign in to Memory Lane Admin.");
  const response=await fetch("/api/ai/admin/quotes",{method:"POST",headers:{Authorization:"Bearer "+data.session.access_token,
   "Content-Type":"application/json","Accept":"application/json"},
   body:JSON.stringify({action:"compose",id:selected.id,quoted_price_aud:price.value,service_label:service.value,
    duration:duration.value,images:images.value,extras:extras.value,style_key:styleSel?styleSel.value:""})});
  const value=await response.json();
  if(!response.ok)throw Error(value.error||"Unable to draft the quote.");
  await load();
  const missing=value.package?.details?.missing||[];
  notice("Draft ready and saved. Read it through, edit anything, Save draft, then Approve."+(missing.length?" Still unknown: "+missing.join(", ")+".":""),true);
 }catch(error){notice(error.message);}
 finally{compose.disabled=false;}
});
openGmail.addEventListener("click",()=>{if(selected)openCompose(window.open("about:blank","_blank"),selected);});
markSent.addEventListener("click",()=>act(markSent,"sent","Marking as sent...",()=>notice("Marked as sent.",true)));
reopen.addEventListener("click",()=>act(reopen,"reopen","Reopening...",()=>notice("Back to draft. Approve again after editing.",true)));
cancel.addEventListener("click",()=>{
 if(!window.confirm("Cancel this quote request? It can't be reopened."))return;
 act(cancel,"cancel","Cancelling...",()=>notice("Request cancelled.",true));
});
// Red counter on the AI Inbox tab: quotes waiting for Ricky (price to set, or a customer needing him).
const WAITING=["pending_review","reviewing","needs_owner"];
function badge(list){
 const n=list.filter(q=>WAITING.includes(q.status)).length;
 for(const host of [document.getElementById("aiInboxTabButton"),document.querySelector('[data-ml-go="inbox"]')]){
  if(!host)continue;
  let b=host.querySelector(".ml-count-badge");
  if(!n){b?.remove();continue;}
  if(!b){b=document.createElement("span");b.className="ml-count-badge";host.appendChild(b);}
  b.textContent=n>9?"9+":String(n);
  b.setAttribute("aria-label",n+" quote request"+(n===1?"":"s")+" waiting");
 }
 const bar=document.getElementById("aiInboxWaitingBar");
 if(bar){bar.hidden=!n;bar.textContent=n?n+" quote request"+(n===1?"":"s")+" waiting for your price. Open AI Inbox.":"";}
}
// Count once after sign-in, without opening the tab.
let primeTries=0;
async function prime(){
 try{
  const {data:s}=await supabaseClient.auth.getSession();
  if(!s.session){if(++primeTries<400)setTimeout(prime,3000);return;}
  const result=await request("GET");badge(result.quotes||[]);
 }catch(_){}
 setTimeout(prime,5*60e3); // keep the counter fresh while the dashboard stays open
}
if(window.memoryLaneAIEnabled)prime();
window.memoryLaneAIInbox={refresh:load};
})();
