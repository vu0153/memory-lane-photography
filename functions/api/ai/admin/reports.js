/* Department head reports + architecture change requests for the 3D office.
 * Reports are deterministic summaries of staging data (no model call per page load).
 * Departments without a live worker say so honestly; nothing is invented.
 * Change requests: GET lists, POST creates (owner), PATCH approves or rejects (owner).
 * Approved requests are implemented by the executor task on the feature branch only.
 */
import {buildFinance,adelaideToday} from "./finance.js";
import {buildStudio} from "./studio.js";
import {aiProject} from "../env-guard.js";
const projectOf=env=>String(env.SUPABASE_URL||"").replace(/\/$/,"");
const reply=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const preview=(request,env)=>!!aiProject(env,request)&&!!env.SUPABASE_SECRET_KEY&&!!env.SUPABASE_PUBLISHABLE_KEY;
async function records(env,table,params="",method="GET",body){
 const r=await fetch(projectOf(env)+"/rest/v1/"+table+params,{
  method,headers:{"apikey":env.SUPABASE_SECRET_KEY,"Content-Type":"application/json","Prefer":"return=representation"},
  body:body===undefined?undefined:JSON.stringify(body)
 });
 if(!r.ok)throw Error("Database query failed");
 return await r.json();
}
async function admin(env,request){
 const token=(request.headers.get("Authorization")||"").match(/^Bearer\s+(\S+)$/i)?.[1];
 if(!token)return null;
 const r=await fetch(projectOf(env)+"/auth/v1/user",{headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+token}});
 if(!r.ok)return null;
 const user=await r.json();
 if(!uuid.test(user?.id||""))return null;
 const yes=await records(env,"admin_users","?select=user_id&user_id=eq."+encodeURIComponent(user.id)+"&limit=1");
 return yes.length?user:null;
}
const sameOrigin=request=>request.headers.get("Origin")===new URL(request.url).origin;
const firstName=email=>{const n=String(email||"").split("@")[0].replace(/[._\d]+/g," ").trim().split(" ")[0]||"client";return n.charAt(0).toUpperCase()+n.slice(1,12);};
const count=(rows,pred)=>rows.filter(pred).length;
const aud=n=>"A$"+(Math.round(Number(n||0)*100)/100).toLocaleString("en-AU");

// Heads and their reports, bilingual. `lines` are short factual sentences.
// One shared picture of the studio: website-form enquiries (bookings) and AI chat quotes are counted
// together, Finance balances feed Booking, and every department's alerts roll up to Atlas.
const TASK_OPEN=["proposed","approved","in_progress","blocked"];
export function buildReports({quotes,sessions,tasks,changes,deptReports,registry,locale,finance=null,bookings=[],studio=null,today=adelaideToday()}){
 const vi=locale==="vi-VN",t=(en,v)=>vi?v:en;
 const since=Date.now()-7*864e5;
 const week=sessions.filter(s=>Date.parse(s.created_at)>=since).length;
 const st=s=>count(quotes,q=>q.status===s);
 const sentOrLater=count(quotes,q=>["sent","negotiating","needs_owner","booked","lost","booking_drafted"].includes(q.status));
 const aiBooked=count(quotes,q=>q.status==="booked");
 const latest=slug=>deptReports.find(r=>r.agent_slug===slug)||null;
 const state=slug=>registry.find(r=>r.slug===slug)?.launch_state||"planned";
 const pendingChanges=count(changes,c=>c.status==="proposed");
 const working=count(changes,c=>["approved","in_progress"].includes(c.status));
 const fmt=d=>{if(!d)return "";const x=new Date(d+"T00:00:00Z");return Number.isNaN(x.getTime())?d:x.toLocaleDateString(vi?"vi-VN":"en-AU",{day:"numeric",month:"short",timeZone:"UTC"});};
 const jobs=finance?.jobs||[];
 const upcomingJobs=jobs.filter(j=>j.status==="booked"&&(!j.date||j.date>=today));
 const webNew=bookings.filter(b=>b.status==="new");
 const webStale=webNew.filter(b=>Date.now()-Date.parse(b.created_at)>24*3600e3);
 const webOpen=count(bookings,b=>["new","contacted","quoted"].includes(b.status));
 const taskFor=slug=>tasks.filter(x=>x.agent_slug===slug&&(TASK_OPEN.includes(x.status)||x.status==="completed")).slice(0,5)
  .map(x=>({title:x.title,status:x.status,result:x.result||null}));
 const out={};
 out.customer_service={head:"Sophie",role:t("Head of Customer Service","Trưởng phòng Chăm sóc khách hàng"),state:state("customer_service"),
  lines:[
   t(`I talked with ${week} visitor${week===1?"":"s"} on the website chat this week.`,`Tuần này mình đã trò chuyện với ${week} khách trên chat website.`),
   t(`Chat quotes: ${st("pending_review")} new, ${st("reviewing")} drafting, ${sentOrLater} sent to customers.`,
     `Báo giá từ chat: ${st("pending_review")} mới, ${st("reviewing")} đang soạn, ${sentOrLater} đã gửi khách.`),
   t(`Website form: ${webNew.length} new, ${webOpen} still open in total.`,`Form website: ${webNew.length} yêu cầu mới, tổng ${webOpen} yêu cầu chưa xong.`),
   sentOrLater?t(`${aiBooked} of ${sentOrLater} sent quotes became bookings (${Math.round(100*aiBooked/sentOrLater)}%).`,
                 `${aiBooked}/${sentOrLater} báo giá đã gửi chốt thành booking (${Math.round(100*aiBooked/sentOrLater)}%).`)
              :t("No quotes have been sent yet, so there is no conversion rate.","Chưa gửi báo giá nào nên chưa có tỉ lệ chốt.")
  ],
  alerts:[...webStale.map(b=>t(`${b.full_name}: website enquiry waiting more than a day for a reply.`,`${b.full_name}: gửi form website hơn 1 ngày mà chưa ai liên hệ.`)),
          ...(st("pending_review")?[t(`${st("pending_review")} chat quote(s) waiting for your price in AI Inbox.`,`${st("pending_review")} báo giá từ chat đang chờ bạn nhập giá trong AI Inbox.`)]:[])],
  recent:quotes.slice(0,5).map(q=>({name:q.package?.client_name||firstName(q.email),status:q.status,at:q.created_at})),
  tasks:taskFor("customer_service")};
 const bookingReport=latest("booking");
 const upcoming=upcomingJobs.slice(0,8).map(j=>({ref:j.ref||"",name:j.name,date:fmt(j.date),time:"",location:"",
  note:j.paid>0?t(`${aud(j.paid)} paid`,`đã trả ${aud(j.paid)}`):""}));
 const noDate=upcomingJobs.filter(j=>!j.date);
 out.booking={head:"Ben",role:t("Head of Booking & Scheduling","Trưởng phòng Đặt lịch"),state:state("booking"),
  lines:[
   t(`${upcomingJobs.length} upcoming booked session(s): ${count(upcomingJobs,j=>j.source==="ai_quote")} from AI chat, ${count(upcomingJobs,j=>j.source==="booking")} from the website form.`,
     `${upcomingJobs.length} buổi chụp sắp tới đã chốt: ${count(upcomingJobs,j=>j.source==="ai_quote")} từ AI chat, ${count(upcomingJobs,j=>j.source==="booking")} từ form website.`),
   bookingReport?(vi&&bookingReport.data?.summary_vi?bookingReport.data.summary_vi:bookingReport.summary):t("My first calendar check hasn't run yet. I check Ricky's Google Calendar every morning.","Mình chưa chạy lần kiểm tra lịch đầu tiên. Mỗi sáng mình sẽ đọc Google Calendar của Ricky."),
  ],
  alerts:[...noDate.map(j=>t(`${j.name}: booked but no session date.`,`${j.name}: đã chốt nhưng chưa có ngày chụp.`)),
          ...((bookingReport?.data?.conflicts||[]).length?[t("Calendar conflicts found in my last check.","Lần kiểm tra lịch gần nhất có trùng lịch.")]:[]),
          ...((bookingReport?.data?.flags||[]).length?[t(`${bookingReport.data.flags.length} record(s) to check from my last calendar run.`,`${bookingReport.data.flags.length} hồ sơ cần kiểm tra từ lần đọc lịch gần nhất.`)]:[])],
  checked_at:bookingReport?.created_at||null,upcoming,calendar:bookingReport?.data||null,tasks:taskFor("booking")};
 const planned=(slug,head,en,vi_,needsEn,needsVi)=>({head,role:t(en,vi_),state:state(slug),
  lines:[t("This department isn't running yet, so I have nothing real to report.","Phòng này chưa hoạt động nên mình chưa có số liệu thật để báo cáo."),
         t("To start work I need: "+needsEn,"Để bắt đầu, mình cần: "+needsVi)],tasks:taskFor(slug)});
 if(studio&&state("studio_operations")!=="planned"){
  const in7=new Date(Date.parse(today+"T00:00:00Z")+7*864e5).toISOString().slice(0,10);
  const soon=studio.filter(j=>j.date&&j.date>=today&&j.date<=in7);
  const editing=studio.filter(j=>j.shoot_done&&j.status==="awaiting_edit");
  const waiting=studio.filter(j=>j.status==="ready_to_deliver"||j.status==="delivering");
  const month=today.slice(0,7),delivered=studio.filter(j=>String(j.delivered_at||"").slice(0,7)===month);
  const failed=studio.filter(j=>j.status==="delivery_failed");
  out.studio_operations={head:"Oscar",role:t("Head of Studio Operations","Trưởng phòng Vận hành Studio"),state:state("studio_operations"),open:"studio",
   lines:[t(`${soon.length} shoot(s) in the next 7 days; ${soon.filter(j=>j.brief_sent_at).length} briefed.`,`${soon.length} buổi chụp trong 7 ngày tới; đã gửi brief ${soon.filter(j=>j.brief_sent_at).length}.`),
    t(`${editing.length} gallery(ies) waiting for your edit, ${waiting.length} waiting for me to deliver.`,`${editing.length} bộ ảnh chờ bạn chỉnh, ${waiting.length} bộ chờ mình gửi khách.`),
    t(`${delivered.length} gallery(ies) delivered this month.`,`Tháng này đã giao ${delivered.length} bộ ảnh.`)],
   alerts:[...failed.map(j=>t(`${j.name}: delivery failed: ${j.failure||"see Studio tab"}.`,`${j.name}: gửi ảnh lỗi: ${j.failure||"xem tab Studio"}.`)),
    ...soon.filter(j=>!j.style_key).map(j=>t(`${j.name}: no style chosen for the ${fmt(j.date)} shoot.`,`${j.name}: buổi chụp ${fmt(j.date)} chưa chọn phong cách.`))],
   upcoming:soon.map(j=>({ref:j.ref||"",name:j.name,date:fmt(j.date),time:"",location:"",note:j.style_name||""})),tasks:taskFor("studio_operations")};
 }else out.studio_operations=planned("studio_operations","Oscar","Head of Studio Operations","Trưởng phòng Vận hành Studio",
  "shoot checklists and a place where edited galleries are tracked (e.g. Google Drive).","checklist buổi chụp và nơi theo dõi gallery đã chỉnh (ví dụ Google Drive).");
 out.marketing=planned("marketing","Mia","Head of Brand & Marketing","Trưởng phòng Thương hiệu & Marketing",
  "access to approved photos and a posting calendar; posts stay owner-approved.","quyền dùng ảnh đã duyệt và lịch đăng bài; bài đăng vẫn do bạn duyệt.");
 out.finance=finance&&state("finance")!=="planned"
  ?{head:"Felix",role:t("Head of Finance & Analytics","Trưởng phòng Tài chính"),state:state("finance"),...finance.report,tasks:taskFor("finance")}
  :planned("finance","Felix","Head of Finance & Analytics","Trưởng phòng Tài chính","payment records.","dữ liệu thanh toán.");
 const openTasks=count(tasks,x=>["proposed"].includes(x.status)),runningTasks=count(tasks,x=>["approved","in_progress"].includes(x.status));
 const deptAlerts=["customer_service","booking","finance","studio_operations"].reduce((a,k)=>a+(out[k].alerts||[]).length,0);
 out.manager={head:"Atlas",role:t("AI Manager","Quản lý AI"),state:"preview",
  lines:[
   t(`${week} website chat${week===1?"":"s"} this week; ${st("pending_review")+st("reviewing")} chat quote(s) and ${webNew.length} website enquiry(ies) waiting.`,
     `${week} cuộc chat tuần này; ${st("pending_review")+st("reviewing")} báo giá chat và ${webNew.length} yêu cầu form website đang chờ.`),
   t(`${upcomingJobs.length} upcoming session(s) booked, ${st("negotiating")} customer(s) in follow-up, ${st("needs_owner")} need your reply.`,
     `${upcomingJobs.length} buổi chụp sắp tới đã chốt, ${st("negotiating")} khách đang được theo dõi, ${st("needs_owner")} khách cần bạn trả lời.`),
   ...(finance?[t(`Money: ${aud(finance.summary.received_month)} received this month, ${aud(finance.summary.outstanding)} still to collect.`,
     `Tiền: tháng này nhận ${aud(finance.summary.received_month)}, còn ${aud(finance.summary.outstanding)} chưa thu.`)]:[]),
   t(`Tasks: ${openTasks} waiting for your approval, ${runningTasks} with the departments. Changes: ${pendingChanges} waiting, ${working} being built.`,
     `Việc: ${openTasks} chờ bạn duyệt, ${runningTasks} đang giao cho các phòng. Thay đổi hệ thống: ${pendingChanges} chờ duyệt, ${working} đang làm.`)
  ],
  alerts:[...(st("needs_owner")?[t("Customers are waiting for your personal reply in Gmail.","Có khách đang chờ bạn trả lời trực tiếp trong Gmail.")]:[]),
          ...(deptAlerts?[t(`${deptAlerts} alert(s) across Sophie, Ben, Felix and Oscar. Click their rooms.`,`Sophie, Ben, Felix và Oscar có tổng ${deptAlerts} cảnh báo. Bấm vào phòng của họ để xem.`)]:[]),
          ...(openTasks?[t("Task proposals need your decision in AI Manager.","Có việc Atlas đề xuất đang chờ bạn duyệt trong AI Manager.")]:[]),
          ...(pendingChanges?[t("Change requests need your decision.","Có đề xuất thay đổi cần bạn quyết định.")]:[])]};
 // One simple home view in Atlas's voice: what Ricky must do, what's coming up, how the studio is going.
 // Department names stay internal; Ricky only deals with Atlas.
 const todo=[];
 const add=(text,open)=>todo.push({text,open:open||null});
 if(st("pending_review"))add(t(`${st("pending_review")} quote request(s) waiting for your price.`,`${st("pending_review")} yêu cầu báo giá đang chờ bạn nhập giá.`),"aiInbox");
 if(st("reviewing"))add(t(`${st("reviewing")} quote draft(s) not sent yet.`,`${st("reviewing")} bản nháp báo giá chưa gửi.`),"aiInbox");
 if(st("needs_owner"))add(t(`${st("needs_owner")} customer(s) waiting for your personal reply in Gmail.`,`${st("needs_owner")} khách đang chờ bạn trả lời trực tiếp trong Gmail.`),null);
 for(const b of webStale)add(t(`${b.full_name}: website form enquiry waiting more than a day.`,`${b.full_name}: gửi form website hơn 1 ngày chưa ai liên hệ.`),"bookings");
 for(const a of out.booking.alerts||[])add(a,"bookings");
 for(const a of out.studio_operations.alerts||[])add(a,"studio");
 for(const a of out.finance.alerts||[])add(a,"finance");
 if(pendingChanges)add(t(`${pendingChanges} system change(s) waiting for your decision.`,`${pendingChanges} đề xuất thay đổi hệ thống chờ bạn quyết định.`),null);
 const studioSoon=new Map((out.studio_operations.upcoming||[]).map(u=>[u.ref+"|"+u.name,u.note]));
 out.home={
  todo,
  upcoming:(out.booking.upcoming||[]).map(u=>({...u,style:studioSoon.get(u.ref+"|"+u.name)||""})),
  status:[
   t(`${week} website chat${week===1?"":"s"} this week.`,`${week} cuộc chat trên web tuần này.`),
   t(`${upcomingJobs.length} upcoming shoot(s) booked, ${st("negotiating")} customer(s) in follow-up.`,`${upcomingJobs.length} buổi chụp sắp tới đã chốt, ${st("negotiating")} khách đang được follow-up.`),
   ...(finance?[t(`${aud(finance.summary.received_month)} received this month, ${aud(finance.summary.outstanding)} still to collect.`,
     `Tháng này đã nhận ${aud(finance.summary.received_month)}, còn ${aud(finance.summary.outstanding)} chưa thu.`)]:[]),
   ...(working?[t(`${working} system change(s) being built.`,`${working} thay đổi hệ thống đang làm.`)]:[])
  ]
 };
 return out;
}

// Same data the dashboard shows, loaded once: used by the reports API and as Atlas's briefing.
export async function loadStudio(env,userId){
 const [prof,quotes,sessions,tasks,changes,deptReports,registry]=await Promise.all([
  records(env,"ai_admin_profiles","?select=locale&user_id=eq."+encodeURIComponent(userId)+"&limit=1"),
  records(env,"ai_quote_requests","?select=id,email,status,quoted_price_aud,booking_reference,package,created_at,updated_at&order=created_at.desc&limit=200"),
  records(env,"ai_chat_sessions","?select=id,created_at&order=created_at.desc&limit=500"),
  records(env,"ai_manager_tasks","?select=id,agent_slug,title,status,result,created_at&order=created_at.desc&limit=200"),
  records(env,"ai_change_requests","?select=id,title,description,kind,proposed_by,status,result,commit_sha,created_at,decided_at&order=created_at.desc&limit=50"),
  records(env,"ai_department_reports","?select=agent_slug,summary,data,created_at&order=created_at.desc&limit=30"),
  records(env,"ai_agent_registry","?select=slug,launch_state")
 ]);
 const [bookings,payments]=await Promise.all([
  records(env,"bookings","?select=id,created_at,full_name,service_type,preferred_date,status,quoted_price&order=created_at.desc&limit=2000").catch(()=>[]),
  records(env,"finance_payments","?select=source,source_id,kind,amount_aud,paid_on&limit=2000").catch(()=>[])
 ]);
 const locale=prof[0]?.locale||"en-AU";
 const finance=buildFinance({bookings,aiQuotes:quotes,payments,locale});
 const studioRows=await records(env,"studio_jobs","?select=source,source_id,status,style_key,drive_url,photo_count,brief_sent_at,reminder_sent_at,submitted_at,delivered_at,review_sent_at,failure&limit=2000").catch(()=>[]);
 const studio=buildStudio({jobs:finance.jobs,studioRows,aiQuotes:quotes});
 return {locale,changes,reports:buildReports({quotes,sessions,tasks,changes,deptReports,registry,locale,finance,bookings,studio})};
}

export async function onRequestGet({request,env}){
 if(!preview(request,env))return reply({error:"Not available"},404);
 try{
  const user=await admin(env,request);
  if(!user)return reply({error:"Admin sign-in required"},403);
  const studio=await loadStudio(env,user.id);
  return reply({generated_at:new Date().toISOString(),...studio});
 }catch(_){return reply({error:"Unable to load reports"},503);}
}

export async function onRequestPost({request,env}){
 if(!preview(request,env))return reply({error:"Not available"},404);
 if(!sameOrigin(request))return reply({error:"Invalid origin"},403);
 try{
  const user=await admin(env,request);
  if(!user)return reply({error:"Admin sign-in required"},403);
  const b=await request.json();
  const title=String(b.title||"").trim().slice(0,140),description=String(b.description||"").trim().slice(0,4000);
  if(title.length<3||!description)return reply({error:"Add a short title and a description."},400);
  // Owner-created requests are approved at creation: the owner is the approver.
  const rows=await records(env,"ai_change_requests","","POST",{title,description,kind:"other",proposed_by:"owner",
   requested_by:user.id,status:"approved",decided_by:user.id,decided_at:new Date().toISOString()});
  return reply({change:rows[0]},201);
 }catch(_){return reply({error:"Unable to save the request"},503);}
}

export async function onRequestPatch({request,env}){
 if(!preview(request,env))return reply({error:"Not available"},404);
 if(!sameOrigin(request))return reply({error:"Invalid origin"},403);
 try{
  const user=await admin(env,request);
  if(!user)return reply({error:"Admin sign-in required"},403);
  const b=await request.json();
  if(!uuid.test(b.id||"")||!["approve","reject"].includes(b.action))return reply({error:"Invalid request"},400);
  const rows=await records(env,"ai_change_requests","?id=eq."+encodeURIComponent(b.id)+"&status=eq.proposed","PATCH",
   {status:b.action==="approve"?"approved":"rejected",decided_by:user.id,decided_at:new Date().toISOString(),updated_at:new Date().toISOString()});
  if(!rows.length)return reply({error:"Already decided. Refresh."},409);
  return reply({change:rows[0]});
 }catch(_){return reply({error:"Unable to update the request"},503);}
}
