/* Department head reports + architecture change requests for the 3D office.
 * Reports are deterministic summaries of staging data (no model call per page load).
 * Departments without a live worker say so honestly; nothing is invented.
 * Change requests: GET lists, POST creates (owner), PATCH approves or rejects (owner).
 * Approved requests are implemented by the executor task on the feature branch only.
 */
import {buildFinance} from "./finance.js";
const PROJECT="https://livorstsjtixdgksuzou.supabase.co";
const reply=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const preview=(request,env)=>{
 const host=new URL(request.url).hostname;
 return host.endsWith(".memory-lane-photography.pages.dev") &&
  host!=="memory-lane-photography.pages.dev" &&
  env.SUPABASE_URL?.replace(/\/$/,"")===PROJECT &&
  !!env.SUPABASE_SECRET_KEY && !!env.SUPABASE_PUBLISHABLE_KEY;
};
async function records(env,table,params="",method="GET",body){
 const r=await fetch(PROJECT+"/rest/v1/"+table+params,{
  method,headers:{"apikey":env.SUPABASE_SECRET_KEY,"Content-Type":"application/json","Prefer":"return=representation"},
  body:body===undefined?undefined:JSON.stringify(body)
 });
 if(!r.ok)throw Error("Database query failed");
 return await r.json();
}
async function admin(env,request){
 const token=(request.headers.get("Authorization")||"").match(/^Bearer\s+(\S+)$/i)?.[1];
 if(!token)return null;
 const r=await fetch(PROJECT+"/auth/v1/user",{headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+token}});
 if(!r.ok)return null;
 const user=await r.json();
 if(!uuid.test(user?.id||""))return null;
 const yes=await records(env,"admin_users","?select=user_id&user_id=eq."+encodeURIComponent(user.id)+"&limit=1");
 return yes.length?user:null;
}
const sameOrigin=request=>request.headers.get("Origin")===new URL(request.url).origin;
const firstName=email=>{const n=String(email||"").split("@")[0].replace(/[._\d]+/g," ").trim().split(" ")[0]||"client";return n.charAt(0).toUpperCase()+n.slice(1,12);};
const count=(rows,pred)=>rows.filter(pred).length;

// Heads and their reports, bilingual. `lines` are short factual sentences.
export function buildReports({quotes,sessions,tasks,changes,deptReports,registry,locale,finance=null}){
 const vi=locale==="vi-VN",t=(en,v)=>vi?v:en;
 const since=Date.now()-7*864e5;
 const week=sessions.filter(s=>Date.parse(s.created_at)>=since).length;
 const st=s=>count(quotes,q=>q.status===s);
 const booked=quotes.filter(q=>q.status==="booked");
 const sentOrLater=count(quotes,q=>["sent","negotiating","needs_owner","booked","lost","booking_drafted"].includes(q.status));
 const revenue=booked.reduce((a,q)=>a+Number(q.quoted_price_aud||0),0);
 const latest=slug=>deptReports.find(r=>r.agent_slug===slug)||null;
 const state=slug=>registry.find(r=>r.slug===slug)?.launch_state||"planned";
 const pendingChanges=count(changes,c=>c.status==="proposed");
 const working=count(changes,c=>["approved","in_progress"].includes(c.status));
 const out={};
 out.manager={head:"Atlas",role:t("AI Manager","Quản lý AI"),state:"preview",
  lines:[
   t(`${week} website chat${week===1?"":"s"} in the last 7 days, ${st("pending_review")+st("reviewing")} quote request(s) waiting for you.`,
     `${week} cuộc chat trên website trong 7 ngày qua, ${st("pending_review")+st("reviewing")} yêu cầu báo giá đang chờ bạn.`),
   t(`${booked.length} booking(s) confirmed, ${st("negotiating")} customer(s) in follow-up, ${st("needs_owner")} need your reply.`,
     `${booked.length} booking đã chốt, ${st("negotiating")} khách đang được theo dõi, ${st("needs_owner")} khách cần bạn trả lời.`),
   t(`${pendingChanges} change request(s) waiting for your approval, ${working} being implemented.`,
     `${pendingChanges} đề xuất thay đổi chờ bạn duyệt, ${working} đề xuất đang được thực hiện.`),
   t(`${count(tasks,x=>x.status==="proposed")} task proposal(s) from earlier planning.`,`${count(tasks,x=>x.status==="proposed")} đề xuất công việc từ các lần lên kế hoạch trước.`)
  ],
  alerts:[...(st("needs_owner")?[t("Customers are waiting for your personal reply in Gmail.","Có khách đang chờ bạn trả lời trực tiếp trong Gmail.")]:[]),
          ...(pendingChanges?[t("Change requests need your decision.","Có đề xuất thay đổi cần bạn quyết định.")]:[])]};
 out.customer_service={head:"Sophie",role:t("Head of Customer Service","Trưởng phòng Chăm sóc khách hàng"),state:state("customer_service"),
  lines:[
   t(`I talked with ${week} visitor${week===1?"":"s"} this week.`,`Tuần này mình đã trò chuyện với ${week} khách trên website.`),
   t(`${quotes.length} quote request(s) so far: ${st("pending_review")} new, ${st("reviewing")} drafting, ${sentOrLater} sent to customers.`,
     `Tổng ${quotes.length} yêu cầu báo giá: ${st("pending_review")} mới, ${st("reviewing")} đang soạn, ${sentOrLater} đã gửi khách.`),
   sentOrLater?t(`${booked.length} of ${sentOrLater} sent quotes became bookings (${Math.round(100*booked.length/sentOrLater)}%).`,
                 `${booked.length}/${sentOrLater} báo giá đã gửi chốt thành booking (${Math.round(100*booked.length/sentOrLater)}%).`)
              :t("No quotes have been sent yet, so there is no conversion rate.","Chưa gửi báo giá nào nên chưa có tỉ lệ chốt.")
  ],
  recent:quotes.slice(0,5).map(q=>({name:firstName(q.email),status:q.status,at:q.created_at}))};
 const bookingReport=latest("booking");
 const upcoming=booked.map(q=>({ref:q.booking_reference,name:firstName(q.email),date:q.package?.details?.date||"",time:q.package?.details?.time||"",location:q.package?.details?.location||""}));
 out.booking={head:"Ben",role:t("Head of Booking & Scheduling","Trưởng phòng Đặt lịch"),state:state("booking"),
  lines:[
   t(`${booked.length} confirmed booking(s) from the website pipeline.`,`${booked.length} booking đã xác nhận từ website.`),
   bookingReport?(vi&&bookingReport.data?.summary_vi?bookingReport.data.summary_vi:bookingReport.summary):t("My first calendar check hasn't run yet. I check Ricky's Google Calendar every morning.","Mình chưa chạy lần kiểm tra lịch đầu tiên. Mỗi sáng mình sẽ đọc Google Calendar của Ricky."),
  ],
  checked_at:bookingReport?.created_at||null,upcoming,calendar:bookingReport?.data||null};
 const planned=(slug,head,en,vi_,needsEn,needsVi)=>({head,role:t(en,vi_),state:state(slug),
  lines:[t("This department isn't running yet, so I have nothing real to report.","Phòng này chưa hoạt động nên mình chưa có số liệu thật để báo cáo."),
         t("To start work I need: "+needsEn,"Để bắt đầu, mình cần: "+needsVi)]});
 out.studio_operations=planned("studio_operations","Oscar","Head of Studio Operations","Trưởng phòng Vận hành Studio",
  "shoot checklists and a place where edited galleries are tracked (e.g. Google Drive).","checklist buổi chụp và nơi theo dõi gallery đã chỉnh (ví dụ Google Drive).");
 out.marketing=planned("marketing","Mia","Head of Brand & Marketing","Trưởng phòng Thương hiệu & Marketing",
  "access to approved photos and a posting calendar; posts stay owner-approved.","quyền dùng ảnh đã duyệt và lịch đăng bài; bài đăng vẫn do bạn duyệt.");
 out.finance=finance&&state("finance")!=="planned"
  ?{head:"Felix",role:t("Head of Finance & Analytics","Trưởng phòng Tài chính"),state:state("finance"),...finance.report}
  :planned("finance","Felix","Head of Finance & Analytics","Trưởng phòng Tài chính",
  `payment records. For now: A$${revenue.toLocaleString("en-AU")} in confirmed bookings (quoted, not paid).`,
  `dữ liệu thanh toán. Hiện tại: A$${revenue.toLocaleString("en-AU")} giá trị booking đã chốt (theo báo giá, chưa phải tiền đã nhận).`);
 return out;
}

export async function onRequestGet({request,env}){
 if(!preview(request,env))return reply({error:"Not available"},404);
 try{
  const user=await admin(env,request);
  if(!user)return reply({error:"Admin sign-in required"},403);
  const [prof,quotes,sessions,tasks,changes,deptReports,registry]=await Promise.all([
   records(env,"ai_admin_profiles","?select=locale&user_id=eq."+encodeURIComponent(user.id)+"&limit=1"),
   records(env,"ai_quote_requests","?select=id,email,status,quoted_price_aud,booking_reference,package,created_at&order=created_at.desc&limit=200"),
   records(env,"ai_chat_sessions","?select=id,created_at&order=created_at.desc&limit=500"),
   records(env,"ai_manager_tasks","?select=id,status&limit=200"),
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
  return reply({generated_at:new Date().toISOString(),locale,
   reports:buildReports({quotes,sessions,tasks,changes,deptReports,registry,locale,finance}),changes});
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
