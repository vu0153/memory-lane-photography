/* Finance department (Felix). Staging Preview only.
 * GET   : website enquiries (bookings) + AI quotes mapped to the same shape, payments, summary.
 * POST  : record a payment {action:"payment", source, source_id, kind, amount, paid_on, method, note}
 *         or remove a mistaken entry {action:"void", id}.
 * Money is never changed on bookings or quotes here; payments are a separate ledger.
 */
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

// Owner decision, 7 Dec 2026: the studio takes no deposit. Payment is due once the session is done.
export const DEPOSIT_REQUIRED=false;
export const KINDS=["deposit","balance","full","refund","other"];
export const METHODS=["bank_transfer","payid","cash","card","other"];
const money=v=>{const n=Number(v);return Number.isFinite(n)?Math.round(n*100)/100:0;};
export const adelaideToday=(now=new Date())=>new Intl.DateTimeFormat("en-CA",{timeZone:"Australia/Adelaide",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
const daysBetween=(a,b)=>Math.round((Date.parse(b+"T00:00:00Z")-Date.parse(a+"T00:00:00Z"))/864e5);

// "10/12/2026", "10-12-2026" (day first, Australian) or "2026-12-10" -> "2026-12-10".
export function isoDate(value){
 const s=String(value||"").trim();
 let m=s.match(/^(\d{4})-(\d{2})-(\d{2})/);
 if(m)return `${m[1]}-${m[2]}-${m[3]}`;
 m=s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
 if(!m)return null;
 const d=+m[1],mo=+m[2];
 if(mo<1||mo>12||d<1||d>31)return null;
 return `${m[3]}-${String(mo).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
}
const AI_STATUS={pending_review:"contacted",reviewing:"contacted",approved:"contacted",sent:"quoted",negotiating:"quoted",
 needs_owner:"quoted",booking_drafted:"quoted",booked:"booked",lost:"cancelled",cancelled:"cancelled"};
const nameFromEmail=email=>{const n=String(email||"").split("@")[0].replace(/[._\d]+/g," ").trim().split(" ")[0]||"Client";return n.charAt(0).toUpperCase()+n.slice(1,30);};
const titleCase=s=>String(s||"").replace(/\b\w/g,c=>c.toUpperCase());

// AI quote -> the legacy enquiry row shape used by the old dashboard (read-only there).
export function mapAiQuote(q,today=adelaideToday()){
 const p=q.package||{},d=p.details||{};
 const date=isoDate(d.date);
 let status=AI_STATUS[q.status]||"new";
 if(status==="booked"&&date&&date<today)status="completed"; // the shoot day has passed
 return {id:"ai:"+q.id,source:"ai",source_id:q.id,ai_status:q.status,created_at:q.created_at,updated_at:q.updated_at||q.created_at,
  full_name:String(p.client_name||"").trim()||nameFromEmail(q.email),email:q.email||null,phone:null,
  service_type:titleCase(p.service_label||p.service||"Not provided"),preferred_date:date,location:d.location||null,
  message:[d.style,d.participants?d.participants+" people":"",p.duration,p.images?p.images+" photos":""].filter(Boolean).join(" · ")||null,
  status,admin_notes:null,quoted_price:q.quoted_price_aud===null||q.quoted_price_aud===undefined?null:money(q.quoted_price_aud),
  booking_reference:q.booking_reference||null};
}

export function buildFinance({bookings=[],aiQuotes=[],payments=[],today=adelaideToday(),locale="en-AU"}){
 const vi=locale==="vi-VN",t=(en,v)=>vi?v:en;
 const aud=n=>"A$"+money(n).toLocaleString("en-AU",{minimumFractionDigits:0,maximumFractionDigits:2});
 const day=d=>new Date(d+"T00:00:00Z").toLocaleDateString(vi?"vi-VN":"en-AU",{day:"numeric",month:"short",timeZone:"UTC"});
 const aiRows=aiQuotes.map(q=>mapAiQuote(q,today));
 const rows=[...bookings.map(b=>({...b,source:"booking",source_id:b.id,quoted_price:b.quoted_price===null?null:money(b.quoted_price)})),...aiRows];
 const paidBy=new Map();
 for(const p of payments){
  const key=p.source+":"+p.source_id,sign=p.kind==="refund"?-1:1;
  paidBy.set(key,money((paidBy.get(key)||0)+sign*money(p.amount_aud)));
 }
 const keyOf=r=>(r.source==="ai"?"ai_quote":"booking")+":"+r.source_id;
 const jobs=rows.filter(r=>["booked","completed"].includes(r.status)&&money(r.quoted_price)>0).map(r=>{
  const paid=paidBy.get(keyOf(r))||0,price=money(r.quoted_price);
  return {source:r.source==="ai"?"ai_quote":"booking",source_id:r.source_id,name:r.full_name,service:r.service_type,date:r.preferred_date,
   status:r.status,price,paid,outstanding:money(Math.max(0,price-paid)),ref:r.booking_reference||null};
 }).sort((a,b)=>String(a.date||"9999").localeCompare(String(b.date||"9999")));
 const month=today.slice(0,7);
 const received=payments.reduce((a,p)=>a+(p.kind==="refund"?-1:1)*money(p.amount_aud),0);
 const receivedMonth=payments.filter(p=>String(p.paid_on).startsWith(month)).reduce((a,p)=>a+(p.kind==="refund"?-1:1)*money(p.amount_aud),0);
 const outstanding=jobs.reduce((a,j)=>a+j.outstanding,0);
 const pipeline=rows.filter(r=>r.status==="quoted").reduce((a,r)=>a+money(r.quoted_price),0);
 const depositNeeded=!DEPOSIT_REQUIRED?[]:jobs.filter(j=>j.status==="booked"&&j.paid<=0&&j.date&&daysBetween(today,j.date)>=0&&daysBetween(today,j.date)<=14);
 const overdue=jobs.filter(j=>j.status==="completed"&&j.outstanding>0);
 const noDate=jobs.filter(j=>j.status==="booked"&&!j.date);
 const summary={received:money(received),received_month:money(receivedMonth),outstanding:money(outstanding),pipeline:money(pipeline),
  booked_value:money(jobs.reduce((a,j)=>a+j.price,0)),jobs:jobs.length,deposit_needed:depositNeeded.length,overdue:overdue.length};
 const lines=[
  t(`Received so far: ${aud(received)}, of which ${aud(receivedMonth)} this month.`,`Đã nhận tổng cộng ${aud(received)}, trong đó tháng này ${aud(receivedMonth)}.`),
  t(`${jobs.length} booked job(s) worth ${aud(summary.booked_value)}; ${aud(outstanding)} still to collect.`,
    `${jobs.length} job đã chốt, tổng giá trị ${aud(summary.booked_value)}; còn ${aud(outstanding)} chưa thu.`),
  t(`Quotes waiting for an answer: ${aud(pipeline)}.`,`Báo giá đang chờ khách trả lời: ${aud(pipeline)}.`)
 ];
 const alerts=[
  ...depositNeeded.map(j=>t(`${j.name}: session on ${day(j.date)}, no deposit recorded yet.`,`${j.name}: chụp ngày ${day(j.date)} mà chưa ghi nhận tiền cọc.`)),
  ...overdue.map(j=>t(`${j.name}: shoot done, ${aud(j.outstanding)} still unpaid.`,`${j.name}: đã chụp xong, còn ${aud(j.outstanding)} chưa thanh toán.`)),
  ...noDate.map(j=>t(`${j.name}: booked without a session date.`,`${j.name}: đã chốt nhưng chưa có ngày chụp.`))
 ];
 return {rows:aiRows,jobs,summary,report:{lines,alerts,open:"finance"}};
}

export async function onRequestGet({request,env}){
 if(!preview(request,env))return reply({error:"Not available"},404);
 try{
  const user=await admin(env,request);
  if(!user)return reply({error:"Admin sign-in required"},403);
  const [prof,bookings,aiQuotes,payments]=await Promise.all([
   records(env,"ai_admin_profiles","?select=locale&user_id=eq."+encodeURIComponent(user.id)+"&limit=1"),
   records(env,"bookings","?select=id,created_at,full_name,service_type,preferred_date,status,quoted_price&order=created_at.desc&limit=2000"),
   records(env,"ai_quote_requests","?select=id,email,status,quoted_price_aud,booking_reference,package,created_at,updated_at&order=created_at.desc&limit=500"),
   records(env,"finance_payments","?select=id,source,source_id,kind,amount_aud,paid_on,method,note,created_at&order=paid_on.desc,created_at.desc&limit=2000")
  ]);
  const locale=prof[0]?.locale||"en-AU";
  const f=buildFinance({bookings,aiQuotes,payments,locale});
  return reply({generated_at:new Date().toISOString(),locale,today:adelaideToday(),...f,payments});
 }catch(_){return reply({error:"Unable to load finance"},503);}
}

export function validatePayment(b,today=adelaideToday()){
 if(!["booking","ai_quote"].includes(b.source))return "Choose a job.";
 // Production bookings use numeric ids, staging bookings and AI quotes use uuids.
 const sid=String(b.source_id??"");
 if(!(uuid.test(sid)||(b.source==="booking"&&/^\d{1,18}$/.test(sid))))return "Choose a job.";
 if(!KINDS.includes(b.kind))return "Choose a payment type.";
 const amount=Number(b.amount);
 if(!Number.isFinite(amount)||amount<=0||amount>100000||Math.round(amount*100)!==amount*100)return "Enter an amount like 150 or 150.50.";
 const d=isoDate(b.paid_on);
 if(!d||d>today)return "Payment date can't be in the future.";
 if(!METHODS.includes(b.method||"bank_transfer"))return "Choose a payment method.";
 if(String(b.note||"").length>500)return "Keep the note under 500 characters.";
 return null;
}

export async function onRequestPost({request,env}){
 if(!preview(request,env))return reply({error:"Not available"},404);
 if(!sameOrigin(request))return reply({error:"Invalid origin"},403);
 try{
  const user=await admin(env,request);
  if(!user)return reply({error:"Admin sign-in required"},403);
  const b=await request.json();
  if(b.action==="void"){
   if(!uuid.test(b.id||""))return reply({error:"Invalid request"},400);
   const gone=await records(env,"finance_payments","?id=eq."+encodeURIComponent(b.id),"DELETE");
   return gone.length?reply({removed:b.id}):reply({error:"Already removed. Refresh."},404);
  }
  if(b.action!=="payment")return reply({error:"Invalid request"},400);
  const problem=validatePayment(b);
  if(problem)return reply({error:problem},400);
  const table=b.source==="booking"?"bookings":"ai_quote_requests";
  const exists=await records(env,table,"?select=id&id=eq."+encodeURIComponent(String(b.source_id))+"&limit=1");
  if(!exists.length)return reply({error:"That job no longer exists. Refresh."},404);
  const rows=await records(env,"finance_payments","","POST",{source:b.source,source_id:String(b.source_id),kind:b.kind,amount_aud:Number(b.amount),
   paid_on:isoDate(b.paid_on),method:b.method||"bank_transfer",note:String(b.note||"").trim()||null,created_by:user.id});
  return reply({payment:rows[0]},201);
 }catch(_){return reply({error:"Unable to save the payment"},503);}
}
