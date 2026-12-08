/* Studio Operations (Oscar): Ricky hands an edited gallery over; Oscar's scheduled task delivers it. */
(function(){
"use strict";
if(!window.memoryLaneAIEnabled)return;
const panel=document.getElementById("aiStudioPanel");
if(!panel)return;
const $=id=>document.getElementById(id);
let data=null,busy=false,locale="en-AU",cover="";
const vi=()=>locale==="vi-VN";
const t=(en,v)=>vi()?v:en;
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
function message(text,isError){const m=$("stuMessage");m.textContent=text||"";m.hidden=!text;m.classList.toggle("is-error",!!isError);}
const fmtDate=d=>{if(!d)return t("No date","Chưa có ngày");const x=new Date(d+"T00:00:00");return Number.isNaN(x.getTime())?d:x.toLocaleDateString(vi()?"vi-VN":"en-AU",{day:"numeric",month:"short",year:"numeric"});};

async function api(method="GET",payload){
 const {data:s}=await supabaseClient.auth.getSession();
 if(!s.session)throw Error("Please sign in to Memory Lane Admin.");
 const r=await fetch("/api/ai/admin/studio",{method,headers:{Authorization:"Bearer "+s.session.access_token,Accept:"application/json",
  ...(payload?{"Content-Type":"application/json"}:{})},...(payload?{body:JSON.stringify(payload)}:{})});
 const v=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(v.error||"Studio is unavailable right now.");
 return v;
}

const STATUS={awaiting_edit:["Editing","Đang chỉnh ảnh",""],ready_to_deliver:["Waiting for Oscar","Chờ Oscar gửi","is-ready"],
 delivering:["Delivering","Đang gửi","is-ready"],delivered:["Delivered","Đã giao","is-done"],delivery_failed:["Needs you","Cần bạn xử lý","is-bad"]};
function statusOf(j){
 if(j.status==="awaiting_edit"&&!j.shoot_done)return [t("Upcoming","Sắp chụp"),""];
 const s=STATUS[j.status]||[j.status,j.status,""];return [t(s[0],s[1]),s[2]];
}
function labels(){
 const L={stuTitle:["Oscar · Studio Operations","Oscar · Vận hành Studio"],
  stuSubtitle:["Shoot briefs, client reminders and gallery delivery.","Kế hoạch buổi chụp, nhắc khách và bàn giao ảnh."],
  stuJobsTitle:["Shoots","Buổi chụp"],stuOnlyOpenLabel:["Hide delivered","Ẩn buổi đã giao"],stuThJob:["Shoot","Buổi chụp"],
  stuThDate:["Date","Ngày"],stuThStyle:["Style","Phong cách"],stuThStatus:["Status","Trạng thái"],
  stuFormTitle:["Hand the gallery to Oscar","Giao ảnh cho Oscar"],
  stuFormHelp:["Paste the Google Drive folder link (shared as \"Anyone with the link\"), pick one cover photo, and Oscar builds the delivery PDF and emails it to the client within the hour.",
   "Dán link thư mục Google Drive (chia sẻ \"Bất kỳ ai có đường liên kết\"), chọn 1 ảnh bìa. Oscar sẽ làm file PDF bàn giao và gửi email cho khách trong vòng 1 tiếng."],
  stuDriveLabel:["Google Drive folder link","Link thư mục Google Drive"],stuCountLabel:["Edited photos","Số ảnh đã chỉnh"],stuStyleLabel:["Style","Phong cách"],
  stuCoverLabel:["Cover photo for the PDF (JPEG or PNG, any size)","Ảnh bìa cho file PDF (JPEG hoặc PNG)"],
  stuNoteLabel:["Personal note for the client (optional)","Lời nhắn riêng cho khách (không bắt buộc)"],
  stuSave:["Send to Oscar","Giao cho Oscar"],stuCancel:["Cancel","Huỷ"],stuRefresh:["Refresh","Tải lại"]};
 for(const [id,[en,v]] of Object.entries(L)){const e=$(id);if(e)e.textContent=t(en,v);}
}
function render(){
 const body=$("stuJobs");body.textContent="";
 const jobs=data.jobs.filter(j=>!$("stuOnlyOpen").checked||j.status!=="delivered");
 if(!jobs.length){const tr=el("tr"),td=el("td","empty-state",t("No booked shoots yet.","Chưa có buổi chụp nào."));td.colSpan=5;tr.appendChild(td);body.appendChild(tr);return;}
 for(const j of jobs){
  const tr=el("tr");
  const who=el("td");who.append(el("div","fin-job-name",j.name),el("small",null,[j.ref,j.service].filter(Boolean).join(" · ")));
  const [label,cls]=statusOf(j);
  const st=el("td");const badge=el("span","stu-status "+cls,label);st.appendChild(badge);
  const notes=[j.brief_sent_at?t("brief sent","đã gửi brief"):"",j.reminder_sent_at?t("client reminded","đã nhắc khách"):"",
   j.review_sent_at?t("review asked","đã xin đánh giá"):""].filter(Boolean);
  if(notes.length)st.appendChild(el("small",null," "+notes.join(" · ")));
  if(j.failure)st.appendChild(el("div","fin-error",j.failure));
  const act=el("td");
  if(j.status==="ready_to_deliver"){
   const b=el("button","admin-button small light",t("Hold","Tạm dừng"));b.type="button";
   b.addEventListener("click",()=>hold(j,b));act.appendChild(b);
  }else if(j.status!=="delivered"&&j.status!=="delivering"){
   const b=el("button","admin-button small",j.status==="delivery_failed"?t("Fix & resend","Sửa và gửi lại"):t("Deliver gallery","Giao ảnh"));b.type="button";
   b.addEventListener("click",()=>openForm(j));act.appendChild(b);
  }else if(j.delivered_at){act.appendChild(el("small",null,fmtDate(String(j.delivered_at).slice(0,10))));}
  tr.append(who,el("td",null,fmtDate(j.date)),el("td",null,j.style_name||"—"),st,act);
  body.appendChild(tr);
 }
}
function openForm(j){
 $("stuSource").value=j.source;$("stuSourceId").value=j.source_id;
 $("stuFormTitle").textContent=t("Hand the gallery to Oscar","Giao ảnh cho Oscar")+" · "+j.name;
 $("stuDrive").value=j.drive_url||"";$("stuCount").value=j.photo_count||"";$("stuStyle").value=j.style_key||"";
 $("stuNote").value="";$("stuCover").value="";cover="";$("stuCoverPreview").hidden=true;$("stuError").hidden=true;
 $("stuForm").hidden=false;$("stuDrive").focus();
}
// Shrink the cover to a WebP about 1400px wide so it fits the database limit.
function compress(file){return new Promise((resolve,reject)=>{
 const img=new Image(),url=URL.createObjectURL(file);
 img.onload=()=>{
  const scale=Math.min(1,1400/img.naturalWidth),c=document.createElement("canvas");
  c.width=Math.round(img.naturalWidth*scale);c.height=Math.round(img.naturalHeight*scale);
  c.getContext("2d").drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(url);
  let q=0.8,out=c.toDataURL("image/webp",q);
  while(out.length>390000&&q>0.4){q-=0.1;out=c.toDataURL("image/webp",q);}
  if(!out.startsWith("data:image/webp"))return reject(Error(t("This browser can't prepare the photo. Try Chrome.","Trình duyệt không xử lý được ảnh. Hãy dùng Chrome.")));
  out.length>400000?reject(Error(t("Photo too large. Pick a smaller one.","Ảnh quá lớn, chọn ảnh khác."))):resolve(out);
 };
 img.onerror=()=>{URL.revokeObjectURL(url);reject(Error(t("Couldn't read that photo.","Không đọc được ảnh này.")));};
 img.src=url;
});}
async function onCover(){
 const f=$("stuCover").files[0];cover="";$("stuCoverPreview").hidden=true;
 if(!f)return;
 try{cover=await compress(f);$("stuCoverPreview").src=cover;$("stuCoverPreview").hidden=false;}
 catch(e){$("stuError").textContent=e.message;$("stuError").hidden=false;}
}
async function save(e){
 e.preventDefault();
 const btn=$("stuSave"),err=$("stuError");btn.disabled=true;err.hidden=true;
 try{
  await api("POST",{action:"deliver",source:$("stuSource").value,source_id:$("stuSourceId").value,drive_url:$("stuDrive").value.trim(),
   photo_count:Number($("stuCount").value),style_key:$("stuStyle").value||undefined,note:$("stuNote").value,cover});
  $("stuForm").hidden=true;
  message(t("Sent to Oscar. The client gets the gallery email within the hour.","Đã giao cho Oscar. Khách sẽ nhận email bàn giao trong vòng 1 tiếng."));
  await refresh();
 }catch(error){err.textContent=error.message;err.hidden=false;}
 finally{btn.disabled=false;}
}
async function hold(j,btn){
 btn.disabled=true;
 try{await api("POST",{action:"hold",source:j.source,source_id:j.source_id});message(t("Delivery on hold.","Đã tạm dừng bàn giao."));await refresh();}
 catch(e){message(e.message,true);btn.disabled=false;}
}
async function refresh(){
 if(busy)return;busy=true;$("stuRefresh").disabled=true;
 try{data=await api();locale=data.locale||"en-AU";labels();render();}
 catch(e){message(e.message,true);}
 finally{busy=false;$("stuRefresh").disabled=false;}
}
$("stuRefresh").addEventListener("click",()=>{message("");refresh();});
$("stuOnlyOpen").addEventListener("change",()=>data&&render());
$("stuForm").addEventListener("submit",save);
$("stuCancel").addEventListener("click",()=>{$("stuForm").hidden=true;});
$("stuCover").addEventListener("change",onCover);
window.memoryLaneStudio={refresh};
})();
