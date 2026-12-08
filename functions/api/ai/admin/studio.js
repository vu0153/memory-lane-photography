/* Studio Operations (Oscar).
 * GET  : booked shoots (website bookings + AI quotes) with their studio_jobs state.
 * POST : {action:"deliver", source, source_id, drive_url, photo_count, cover, note, style_key}
 *          Ricky hands over the edited gallery; Oscar's scheduled task builds the delivery PDF and emails it.
 *        {action:"hold", source, source_id}   take a submitted delivery back before Oscar sends it.
 *        {action:"style", source, source_id, style_key}
 * Never sends email itself.
 */
import {aiProject} from "../env-guard.js";
import {buildFinance,adelaideToday} from "./finance.js";
import {STYLE_KEYS,styleByKey} from "../style-library.js";
const projectOf=env=>String(env.SUPABASE_URL||"").replace(/\/$/,"");
const reply=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ready=(request,env)=>!!aiProject(env,request)&&!!env.SUPABASE_SECRET_KEY&&!!env.SUPABASE_PUBLISHABLE_KEY;
async function records(env,table,params="",method="GET",body,prefer="return=representation"){
 const r=await fetch(projectOf(env)+"/rest/v1/"+table+params,{
  method,headers:{"apikey":env.SUPABASE_SECRET_KEY,"Content-Type":"application/json","Prefer":prefer},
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
const validSource=(source,id)=>{
 const sid=String(id??"");
 return (source==="ai_quote"&&uuid.test(sid))||(source==="booking"&&(uuid.test(sid)||/^\d{1,18}$/.test(sid)));
};
export const DRIVE_RE=/^https:\/\/drive\.google\.com\/[A-Za-z0-9/_?=&.%-]{10,400}$/;

export function validateDelivery(b){
 if(!validSource(b.source,b.source_id))return "Choose a shoot.";
 const url=String(b.drive_url||"").trim();
 if(!DRIVE_RE.test(url))return "Paste the Google Drive folder link (https://drive.google.com/...).";
 const n=Number(b.photo_count);
 if(!Number.isInteger(n)||n<1||n>5000)return "Enter how many edited photos are in the gallery.";
 const cover=String(b.cover||"").replace(/^data:image\/webp;base64,/,"");
 if(cover&&(!/^UklGR[A-Za-z0-9+/=]+$/.test(cover)||cover.length<100||cover.length>400000))return "The cover photo couldn't be read. Pick another photo.";
 if(String(b.note||"").length>600)return "Keep the personal note under 600 characters.";
 if(b.style_key&&!STYLE_KEYS.includes(b.style_key))return "Unknown style.";
 return null;
}

// Shoot list for the Studio tab: Finance's job list (both sources) joined with studio_jobs.
export function buildStudio({jobs,studioRows,aiQuotes,today=adelaideToday()}){
 const byKey=new Map(studioRows.map(r=>[r.source+":"+r.source_id,r]));
 const quoteStyle=new Map(aiQuotes.map(q=>[q.id,q.package?.style_key||q.package?.details?.style_key||null]));
 return jobs.map(j=>{
  const s=byKey.get(j.source+":"+j.source_id)||{};
  const style=s.style_key||(j.source==="ai_quote"?quoteStyle.get(j.source_id):null)||null;
  return {source:j.source,source_id:String(j.source_id),name:j.name,service:j.service,date:j.date,ref:j.ref,
   shoot_done:!!j.date&&j.date<today,status:s.status||"awaiting_edit",style_key:style,style_name:styleByKey(style)?.name||null,
   drive_url:s.drive_url||null,photo_count:s.photo_count||null,has_cover:!!s.has_cover,
   brief_sent_at:s.brief_sent_at||null,reminder_sent_at:s.reminder_sent_at||null,
   submitted_at:s.submitted_at||null,delivered_at:s.delivered_at||null,review_sent_at:s.review_sent_at||null,failure:s.failure||null};
 }).sort((a,b)=>String(b.date||"").localeCompare(String(a.date||"")));
}

async function load(env){
 const [bookings,aiQuotes,studioRows]=await Promise.all([
  records(env,"bookings","?select=id,created_at,full_name,service_type,preferred_date,status,quoted_price&order=created_at.desc&limit=2000"),
  records(env,"ai_quote_requests","?select=id,email,status,quoted_price_aud,booking_reference,package,created_at,updated_at&order=created_at.desc&limit=500"),
  records(env,"studio_jobs","?select=source,source_id,status,style_key,drive_url,photo_count,brief_sent_at,reminder_sent_at,submitted_at,delivered_at,review_sent_at,failure&limit=2000")
 ]);
 // Only a yes/no for the cover; the image bytes never leave the database for the list.
 const withCover=new Set((await records(env,"studio_jobs","?select=source,source_id&cover_webp_base64=not.is.null&limit=2000")).map(r=>r.source+":"+r.source_id));
 const rows=studioRows.map(r=>({...r,has_cover:withCover.has(r.source+":"+r.source_id)}));
 const {jobs}=buildFinance({bookings,aiQuotes});
 return {jobs:buildStudio({jobs,studioRows:rows,aiQuotes})};
}

export async function onRequestGet({request,env}){
 if(!ready(request,env))return reply({error:"Not available"},404);
 try{
  const user=await admin(env,request);
  if(!user)return reply({error:"Admin sign-in required"},403);
  const prof=await records(env,"ai_admin_profiles","?select=locale&user_id=eq."+encodeURIComponent(user.id)+"&limit=1");
  return reply({locale:prof[0]?.locale||"en-AU",today:adelaideToday(),...(await load(env))});
 }catch(_){return reply({error:"Unable to load studio jobs"},503);}
}

export async function onRequestPost({request,env}){
 if(!ready(request,env))return reply({error:"Not available"},404);
 if(!sameOrigin(request))return reply({error:"Invalid origin"},403);
 if(Number(request.headers.get("Content-Length")||0)>600000)return reply({error:"Cover photo too large"},413);
 try{
  const user=await admin(env,request);
  if(!user)return reply({error:"Admin sign-in required"},403);
  const b=await request.json();
  if(!validSource(b.source,b.source_id))return reply({error:"Choose a shoot."},400);
  const key="?source=eq."+b.source+"&source_id=eq."+encodeURIComponent(String(b.source_id));
  const {jobs}=await load(env);
  const job=jobs.find(j=>j.source===b.source&&j.source_id===String(b.source_id));
  if(!job)return reply({error:"That shoot isn't booked. Refresh."},404);
  const upsert=fields=>records(env,"studio_jobs","?on_conflict=source,source_id","POST",
   {source:b.source,source_id:String(b.source_id),...fields,updated_at:new Date().toISOString()},
   "return=representation,resolution=merge-duplicates");
  if(b.action==="style"){
   if(!STYLE_KEYS.includes(b.style_key))return reply({error:"Unknown style."},400);
   await upsert({style_key:b.style_key});
   return reply({ok:true});
  }
  if(b.action==="hold"){
   const rows=await records(env,"studio_jobs",key+"&status=eq.ready_to_deliver","PATCH",{status:"awaiting_edit",updated_at:new Date().toISOString()});
   return rows.length?reply({ok:true}):reply({error:"Oscar has already started or finished this delivery."},409);
  }
  if(b.action!=="deliver")return reply({error:"Invalid request"},400);
  const problem=validateDelivery(b);
  if(problem)return reply({error:problem},400);
  if(["delivering","delivered"].includes(job.status))return reply({error:"This gallery has already been delivered."},409);
  const cover=String(b.cover||"").replace(/^data:image\/webp;base64,/,"")||undefined;
  await upsert({status:"ready_to_deliver",drive_url:String(b.drive_url).trim(),photo_count:Number(b.photo_count),
   ...(cover?{cover_webp_base64:cover}:{}),delivery_note:String(b.note||"").trim()||null,
   ...(b.style_key?{style_key:b.style_key}:{}),submitted_at:new Date().toISOString(),failure:null});
  return reply({ok:true,status:"ready_to_deliver"},201);
 }catch(_){return reply({error:"Unable to save. Try again."},503);}
}
