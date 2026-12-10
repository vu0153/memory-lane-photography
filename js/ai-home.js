/* Atlas home: the one place Ricky looks. What needs him, what's coming up, how the studio is going.
 * Mounts into every .atlas-home-mount (production admin tab and Preview dashboard). Text only, no innerHTML from data. */
(function(){
"use strict";
if(!window.memoryLaneAIEnabled)return;
// Opens the memory-lane-photography project in the Claude app, where Ricky talks to Atlas.
const ATLAS_URL="https://claude.ai/project/01a05fea-c45a-77da-a826-266e14455a31";
let locale="vi-VN",busy=false;
const t=(en,vi)=>locale==="vi-VN"?vi:en;
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=String(text);return e;};

async function token(){
 const {data}=await supabaseClient.auth.getSession();
 if(!data.session)throw Error(t("Please sign in again.","Bạn cần đăng nhập lại."));
 return data.session.access_token;
}
function open(tab){
 if(!tab)return;
 if(window.memoryLaneAIDashboard){ // Preview dashboard uses its own section names
  const map={aiInbox:"inbox",studio:"studio",finance:"finance"};
  if(map[tab])window.memoryLaneAIDashboard.openSection(map[tab]);
  return;
 }
 document.querySelector(`.admin-tab-button[data-tab="${tab}"]`)?.click();
}
function card(title,sub,icon){
 const c=el("article","atlas-card");
 const h=el("div","atlas-card-head");
 const ic=el("span","atlas-card-icon",icon);ic.setAttribute("aria-hidden","true");
 const tx=el("div");tx.append(el("h3",null,title),el("small",null,sub));
 h.append(ic,tx);c.appendChild(h);
 const body=el("div","atlas-card-body");c.appendChild(body);
 return {c,body};
}
function render(mount,data){
 mount.textContent="";
 const home=data.reports?.home||{todo:[],upcoming:[],status:[]};
 const top=el("div","atlas-top");
 const who=el("div","atlas-who");
 const av=el("span","atlas-avatar","A");av.setAttribute("aria-hidden","true");
 const txt=el("div");
 txt.append(el("h2",null,"Atlas"),el("p",null,t("Your studio assistant. Message Atlas for anything; it reports here and on your phone.","Trợ lý vận hành studio của bạn. Cần gì cứ nhắn Atlas, Atlas báo cáo ở đây và trên điện thoại.")));
 who.append(av,txt);
 const actions=el("div","atlas-actions");
 const msg=el("a","atlas-btn primary",t("Message Atlas","Nhắn Atlas"));
 msg.href=ATLAS_URL;msg.target="_blank";msg.rel="noopener";
 const ref=el("button","atlas-btn",t("Refresh","Làm mới"));ref.type="button";ref.addEventListener("click",refresh);
 actions.append(msg,ref);top.append(who,actions);mount.appendChild(top);

 const grid=el("div","atlas-grid");
 const todo=card(t("Needs you","Cần bạn làm"),home.todo.length?t(`${home.todo.length} item(s)`,`${home.todo.length} việc`):t("All clear","Không có gì"),"!");
 todo.c.classList.add(home.todo.length?"has-items":"clear");
 if(!home.todo.length)todo.body.appendChild(el("p","atlas-empty",t("Nothing needs you right now. Atlas will tell you when something does.","Hiện không có việc gì cần bạn. Có việc Atlas sẽ báo.")));
 for(const item of home.todo){
  const row=el(item.open?"button":"div","atlas-row"+(item.open?" link":""));
  if(item.open){row.type="button";row.addEventListener("click",()=>open(item.open));}
  row.appendChild(el("span",null,item.text));
  if(item.open)row.appendChild(el("span","atlas-go",t("Open","Mở")+" →"));
  todo.body.appendChild(row);
 }
 const up=card(t("Coming up","Lịch chụp sắp tới"),t("Booked shoots","Các buổi đã chốt"),"◷");
 if(!home.upcoming.length)up.body.appendChild(el("p","atlas-empty",t("No booked shoots yet.","Chưa có buổi chụp nào sắp tới.")));
 for(const u of home.upcoming){
  const row=el("div","atlas-row shoot");
  row.append(el("strong","atlas-date",u.date||t("No date","Chưa có ngày")));
  const info=el("span");info.textContent=u.name+(u.ref?" · "+u.ref:"")+(u.style?" · "+u.style:"");
  row.appendChild(info);up.body.appendChild(row);
 }
 const st=card(t("Studio at a glance","Tình hình studio"),t("Live figures","Số liệu thật"),"≡");
 for(const line of home.status)st.body.appendChild(el("p","atlas-line",line));
 grid.append(todo.c,up.c,st.c);mount.appendChild(grid);

 const guide=el("details","atlas-guide");
 guide.appendChild(el("summary",null,t("How it works (1 minute)","Cách vận hành (1 phút)")));
 const steps=[
  t("Customers chat with Sophie on the website, day and night. When they want a quote, it appears under Needs you.","Khách chat với Sophie trên web, cả ngày lẫn đêm. Khi khách muốn báo giá, việc đó hiện ở mục Cần bạn làm."),
  t("You enter the price in Quotes. The email is written for you; you check it and send.","Bạn nhập giá trong Báo giá. Email được soạn sẵn, bạn đọc lại rồi gửi."),
  t("Atlas does the rest every hour: follow-ups, booking confirmations with PDF, calendar holds, concept packs, reminders and review requests.","Atlas tự làm phần còn lại mỗi giờ: follow-up, gửi xác nhận booking kèm PDF, giữ lịch, Concept Pack, nhắc khách, xin review."),
  t("Gallery ready? Upload to Google Drive, share as Anyone with the link, then message Atlas: deliver photos, folder X.","Ảnh xong? Upload lên Google Drive, chia sẻ Anyone with the link, rồi nhắn Atlas: giao ảnh, folder X."),
  t("Anything else (changes to the website, prices, questions): message Atlas in plain words.","Mọi việc khác (sửa web, đổi giá, hỏi số liệu): nhắn Atlas bằng lời bình thường.")
 ];
 const ol=el("ol");for(const s of steps)ol.appendChild(el("li",null,s));guide.appendChild(ol);
 mount.appendChild(guide);
 mount.appendChild(el("p","atlas-fresh",t("Updated ","Cập nhật lúc ")+new Date(data.generated_at||Date.now()).toLocaleTimeString(locale,{hour:"2-digit",minute:"2-digit",timeZone:"Australia/Adelaide"})));
}
async function refresh(){
 const mounts=[...document.querySelectorAll(".atlas-home-mount")];
 if(!mounts.length||busy)return;busy=true;
 try{
  const r=await fetch("/api/ai/admin/reports",{headers:{Authorization:"Bearer "+await token(),Accept:"application/json"},cache:"no-store"});
  const data=await r.json();
  if(!r.ok)throw Error(data.error||"Unable to load");
  locale=data.locale||locale;
  for(const m of mounts)render(m,data);
 }catch(e){
  for(const m of mounts){m.textContent="";m.appendChild(el("p","atlas-empty",t("Atlas couldn't load the studio data. Press refresh or sign in again.","Atlas chưa tải được dữ liệu. Bấm Làm mới hoặc đăng nhập lại.")));}
 }finally{busy=false;}
}
window.memoryLaneAtlasHome={refresh};
})();
