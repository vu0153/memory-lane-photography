/* Finance & Reports (Felix). Branch Preview only.
 * Felix's summary, balances per booked job, payment ledger, plus the original revenue dashboard
 * (stats, charts, filters, status, notes, price, delete, PDF export) moved in from the legacy admin.
 */
(function(){
"use strict";
if(!window.memoryLaneAIEnabled)return;
const panel=document.getElementById("aiFinancePanel");
if(!panel)return;
const $=id=>document.getElementById(id);
let data=null,busy=false,locale="en-AU";
const vi=()=>locale==="vi-VN";
const t=(en,v)=>vi()?v:en;
const aud=n=>new Intl.NumberFormat("en-AU",{style:"currency",currency:"AUD",maximumFractionDigits:2,minimumFractionDigits:0}).format(Number(n)||0);
const fmtDate=d=>{if(!d)return t("No date","Chưa có ngày");const x=new Date(d+"T00:00:00");return Number.isNaN(x.getTime())?d:x.toLocaleDateString(vi()?"vi-VN":"en-AU",{day:"numeric",month:"short",year:"numeric"});};
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
function message(text,isError){const m=$("finMessage");m.textContent=text||"";m.hidden=!text;m.classList.toggle("is-error",!!isError);}

async function api(method="GET",payload){
 const {data:s}=await supabaseClient.auth.getSession();
 if(!s.session)throw Error("Please sign in to Memory Lane Admin.");
 const r=await fetch("/api/ai/admin/finance",{method,headers:{Authorization:"Bearer "+s.session.access_token,Accept:"application/json",
  ...(payload?{"Content-Type":"application/json"}:{})},...(payload?{body:JSON.stringify(payload)}:{})});
 const v=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(v.error||"Finance is unavailable right now.");
 return v;
}

function mountLegacy(){
 // Preview AI dashboard hides the legacy admin, so the revenue dashboard moves into Finance.
 // In the production admin the Bookings tab keeps it; Finance shows Felix's part only.
 if(!window.memoryLaneIsBranchPreview)return;
 const legacy=$("bookingsPanel"),slot=$("finLegacySlot");
 if(legacy&&slot&&legacy.parentElement!==slot){slot.appendChild(legacy);}
 legacy?.classList.add("active");
}

function labels(){
 const L={finTitle:["Felix · Finance & Reports","Felix · Tài chính & Báo cáo"],
  finSubtitle:["Money received, balances to collect and the full enquiry and revenue dashboard.","Tiền đã nhận, khoản còn phải thu và toàn bộ bảng doanh thu, yêu cầu đặt lịch."],
  finJobsTitle:["Booked jobs & balances","Job đã chốt & số dư"],finOnlyOwingLabel:["Only jobs with money owing","Chỉ hiện job còn nợ"],
  finThJob:["Job","Job"],finThDate:["Session","Ngày chụp"],finThPrice:["Price","Giá"],finThPaid:["Paid","Đã trả"],finThOwing:["Owing","Còn nợ"],
  finPayTitle:["Record a payment","Ghi nhận thanh toán"],finPayKindLabel:["Type","Loại"],finPayAmountLabel:["Amount (A$)","Số tiền (A$)"],
  finPayDateLabel:["Date received","Ngày nhận"],finPayMethodLabel:["Method","Hình thức"],finPayNoteLabel:["Note (optional)","Ghi chú (không bắt buộc)"],
  finPaySave:["Save payment","Lưu thanh toán"],finPayCancel:["Cancel","Huỷ"],finHistoryTitle:["Payment history","Lịch sử thanh toán"],
  finThPaidOn:["Date","Ngày"],finThFor:["For","Cho job"],finThType:["Type","Loại"],finThMethod:["Method","Hình thức"],finThAmount:["Amount","Số tiền"],
  finRefresh:["Refresh","Tải lại"]};
 for(const [id,[en,v]] of Object.entries(L)){const e=$(id);if(e)e.textContent=t(en,v);}
 const opts={finPayKind:{deposit:["Deposit","Tiền cọc"],balance:["Balance","Phần còn lại"],full:["Paid in full","Trả đủ một lần"],refund:["Refund","Hoàn tiền"],other:["Other","Khác"]},
  finPayMethod:{bank_transfer:["Bank transfer","Chuyển khoản"],payid:["PayID","PayID"],cash:["Cash","Tiền mặt"],card:["Card","Thẻ"],other:["Other","Khác"]}};
 for(const [id,map] of Object.entries(opts))for(const o of $(id).options)if(map[o.value])o.textContent=t(...map[o.value]);
}
const KIND={deposit:["Deposit","Tiền cọc"],balance:["Balance","Phần còn lại"],full:["Paid in full","Trả đủ"],refund:["Refund","Hoàn tiền"],other:["Other","Khác"]};
const METHOD={bank_transfer:["Bank transfer","Chuyển khoản"],payid:["PayID","PayID"],cash:["Cash","Tiền mặt"],card:["Card","Thẻ"],other:["Other","Khác"]};

function renderCards(){
 const s=data.summary,box=$("finCards");box.textContent="";
 const cards=[
  [t("Received","Đã nhận"),aud(s.received),t("All payments recorded","Tổng các khoản đã ghi nhận")],
  [t("This month","Tháng này"),aud(s.received_month),t("Received this month","Nhận trong tháng")],
  [t("To collect","Cần thu"),aud(s.outstanding),t(`${s.jobs} booked job(s)`,`${s.jobs} job đã chốt`),s.outstanding>0],
  [t("Quotes waiting","Báo giá chờ"),aud(s.pipeline),t("Website + AI chat","Website + AI chat")]
 ];
 for(const [label,value,note,warn] of cards){
  const c=el("article","fin-card"+(warn?" is-warn":""));
  c.append(el("span","fin-card-label",label),el("strong","fin-card-value",value),el("span","fin-card-note",note));box.appendChild(c);
 }
}
function renderReport(){
 const r=data.report,box=$("finReport");box.textContent="";
 const bubble=el("div","fin-speech");for(const l of r.lines)bubble.appendChild(el("p",null,l));box.appendChild(bubble);
 if(r.alerts.length){const ul=el("ul","fin-alerts");for(const a of r.alerts)ul.appendChild(el("li",null,a));box.appendChild(ul);}
 box.hidden=false;
}
function renderJobs(){
 const body=$("finJobs");body.textContent="";
 const jobs=data.jobs.filter(j=>!$("finOnlyOwing").checked||j.outstanding>0);
 if(!jobs.length){const tr=el("tr");const td=el("td","empty-state",t("No booked jobs yet.","Chưa có job nào được chốt."));td.colSpan=6;tr.appendChild(td);body.appendChild(tr);return;}
 for(const j of jobs){
  const tr=el("tr");
  const who=el("td");who.append(el("div","fin-job-name",j.name),el("small",null,[j.ref,j.service,j.source==="ai_quote"?"AI chat":t("Website form","Form website")].filter(Boolean).join(" · ")));
  const owing=el("td","fin-num"+(j.outstanding>0?" is-owing":" is-clear"),j.outstanding>0?aud(j.outstanding):t("Paid","Đủ"));
  const act=el("td");const b=el("button","admin-button small light",t("Record payment","Ghi thanh toán"));b.type="button";
  b.addEventListener("click",()=>openPay(j));act.appendChild(b);
  tr.append(who,el("td",null,fmtDate(j.date)),el("td","fin-num",aud(j.price)),el("td","fin-num",aud(j.paid)),owing,act);
  body.appendChild(tr);
 }
}
function renderHistory(){
 const body=$("finHistory");body.textContent="";
 const names=new Map(data.jobs.map(j=>[j.source+":"+j.source_id,j.name]));
 if(!data.payments.length){const tr=el("tr");const td=el("td","empty-state",t("No payments recorded yet.","Chưa có khoản thanh toán nào."));td.colSpan=6;tr.appendChild(td);body.appendChild(tr);return;}
 for(const p of data.payments){
  const tr=el("tr");
  const rm=el("button","fin-link",t("Remove","Xoá"));rm.type="button";
  rm.addEventListener("click",()=>voidPayment(p,rm));
  const td=el("td");td.appendChild(rm);
  tr.append(el("td",null,fmtDate(p.paid_on)),el("td",null,names.get(p.source+":"+p.source_id)||t("Job not booked","Job chưa chốt")),
   el("td",null,t(...(KIND[p.kind]||[p.kind,p.kind]))),el("td",null,t(...(METHOD[p.method]||[p.method,p.method]))),
   el("td","fin-num"+(p.kind==="refund"?" is-owing":""),(p.kind==="refund"?"−":"")+aud(p.amount_aud)),td);
  body.appendChild(tr);
 }
}

function openPay(job){
 const f=$("finPayForm");
 $("finPaySource").value=job.source;$("finPaySourceId").value=job.source_id;
 $("finPayTitle").textContent=t("Record a payment","Ghi nhận thanh toán")+" · "+job.name;
 $("finPayKind").value=job.paid>0?"balance":"deposit";
 $("finPayAmount").value=job.outstanding>0?job.outstanding:"";
 $("finPayDate").value=data.today;$("finPayDate").max=data.today;
 $("finPayMethod").value="bank_transfer";$("finPayNote").value="";$("finPayError").hidden=true;
 f.hidden=false;$("finPayAmount").focus();
}
async function savePay(e){
 e.preventDefault();
 const btn=$("finPaySave"),err=$("finPayError");btn.disabled=true;err.hidden=true;
 try{
  await api("POST",{action:"payment",source:$("finPaySource").value,source_id:$("finPaySourceId").value,kind:$("finPayKind").value,
   amount:$("finPayAmount").value,paid_on:$("finPayDate").value,method:$("finPayMethod").value,note:$("finPayNote").value});
  $("finPayForm").hidden=true;message(t("Payment saved.","Đã lưu thanh toán."));
  await refresh();
 }catch(error){err.textContent=error.message;err.hidden=false;}
 finally{btn.disabled=false;}
}
async function voidPayment(p,btn){
 if(!window.confirm(t(`Remove this ${aud(p.amount_aud)} payment record? Use this only for a mistake.`,`Xoá bản ghi thanh toán ${aud(p.amount_aud)} này? Chỉ dùng khi ghi nhầm.`)))return;
 btn.disabled=true;
 try{await api("POST",{action:"void",id:p.id});message(t("Payment record removed.","Đã xoá bản ghi thanh toán."));await refresh();}
 catch(error){message(error.message,true);btn.disabled=false;}
}

async function refresh(){
 if(busy)return;busy=true;$("finRefresh").disabled=true;
 mountLegacy();
 try{
  data=await api();locale=data.locale||"en-AU";
  window.memoryLaneFinanceRows=data.rows;
  labels();renderCards();renderReport();renderJobs();renderHistory();
  if(typeof loadBookings==="function")await loadBookings();
 }catch(error){message(error.message,true);}
 finally{busy=false;$("finRefresh").disabled=false;}
}

$("finRefresh").addEventListener("click",()=>{message("");refresh();});
$("finOnlyOwing").addEventListener("change",()=>data&&renderJobs());
$("finPayForm").addEventListener("submit",savePay);
$("finPayCancel").addEventListener("click",()=>{$("finPayForm").hidden=true;});
window.memoryLaneFinance={refresh};
})();
