/* Admin quote queue API: bearer JWT, verified via Supabase Auth and admin_users.
 * This endpoint never sends email. Lifecycle:
 *   pending_review -> reviewing (draft saved) -> approved (content locked, owner opens a
 *   prefilled Gmail compose window and sends it themselves) -> sent (owner confirms).
 * reopen: approved -> reviewing (edits require approving again). cancel: any open state.
 */
const json=(v,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const configured=(env,request)=>{const host=new URL(request.url).hostname;
 return host.endsWith(".memory-lane-photography.pages.dev") && host!=="memory-lane-photography.pages.dev" &&
 env.SUPABASE_URL?.replace(/\/$/,"")==="https://livorstsjtixdgksuzou.supabase.co" &&
 !!env.SUPABASE_SECRET_KEY&&!!env.SUPABASE_PUBLISHABLE_KEY;
};
async function adminUser(request,env){
 const h=request.headers.get("Authorization")||"";
 const m=h.match(/^Bearer\s+(.+)$/i);if(!m)return null;
 const response=await fetch(env.SUPABASE_URL.replace(/\/$/,"")+"/auth/v1/user",{
   headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,Authorization:"Bearer "+m[1]}});
 if(!response.ok)return null;
 const user=await response.json();
 if(!user.id)return null;
 const admins=await data(env,"admin_users","GET","?select=user_id&user_id=eq."+encodeURIComponent(user.id)+"&limit=1");
 return admins[0]?user:null;
}
async function data(env,table,method="GET",query="",body){
 const r=await fetch(env.SUPABASE_URL.replace(/\/$/,"")+"/rest/v1/"+table+query,{
  method,headers:{apikey:env.SUPABASE_SECRET_KEY,
   "Content-Type":"application/json",Prefer:"return=representation"},
  body:body===undefined?undefined:JSON.stringify(body)});
 if(!r.ok)throw Error("Database operation failed");
 return r.json();
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export async function onRequestGet({request,env}){
 if(!configured(env,request))return json({error:"Admin review not configured"},503);
 try{
  if(!await adminUser(request,env))return json({error:"Admin authorization required"},403);
  const quotes=await data(env,"ai_quote_requests","GET",
    "?select=id,session_id,email,status,context_excerpt,quoted_price_aud,email_subject,email_body,approved_at,created_at,updated_at&order=created_at.desc&limit=60");
  return json({quotes});
 }catch(_){return json({error:"Unable to load quote requests"},503);}
}
export async function onRequestPatch({request,env}){
 if(!configured(env,request))return json({error:"Admin review not configured"},503);
 if(request.headers.get("Origin")!==new URL(request.url).origin)return json({error:"Invalid origin"},403);
 try{
  const user=await adminUser(request,env);
  if(!user)return json({error:"Admin authorization required"},403);
  const body=await request.json();
  if(!uuid.test(body.id||""))return json({error:"Invalid quote ID"},400);
  if(body.action&&body.action!=="draft")return await transition(env,user,body);
  if(body.status!=="reviewing")return json({error:"Only draft review is available"},400);
  if(typeof body.email_subject!=="string"||body.email_subject.length>150||
     typeof body.email_body!=="string"||body.email_body.length>6000)
     return json({error:"Invalid draft"},400);
  const price=body.quoted_price_aud===""||body.quoted_price_aud==null?null:Number(body.quoted_price_aud);
  if(price!==null&&(!Number.isFinite(price)||price<0||price>100000))return json({error:"Invalid price"},400);
  const out=await data(env,"ai_quote_requests","PATCH",
    "?id=eq."+encodeURIComponent(body.id)+"&status=in.(pending_review,reviewing)",
    {status:"reviewing",quoted_price_aud:price,email_subject:body.email_subject.trim(),
     email_body:body.email_body.trim(),updated_at:new Date().toISOString()});
  if(!out.length)return json({error:"Request already changed. Refresh to review."},409);
  return json({saved:true,id:out[0].id,status:"reviewing"});
 }catch(_){return json({error:"Unable to save quote draft"},503);}
}

const EMAIL=/^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/;
// Each action moves exactly one row from an allowed state; the status filter in the
// PATCH makes double clicks and concurrent tabs harmless (second call gets 409).
async function transition(env,user,body){
 const now=new Date().toISOString();
 const filter=state=>"?id=eq."+encodeURIComponent(body.id)+"&status="+state;
 let out;
 if(body.action==="approve"){
  const rows=await data(env,"ai_quote_requests","GET",filter("eq.reviewing")+"&select=email,quoted_price_aud,email_subject,email_body");
  const q=rows[0];
  if(!q)return json({error:"Save the draft before approving."},409);
  if(q.quoted_price_aud==null||!q.email_subject?.trim()||!q.email_body?.trim())
   return json({error:"Price, subject and email content are required before approval."},400);
  if(!EMAIL.test(q.email))return json({error:"Customer email looks invalid. Contact them another way."},400);
  out=await data(env,"ai_quote_requests","PATCH",filter("eq.reviewing"),
   {status:"approved",approved_by:user.id,approved_at:now,updated_at:now});
 }else if(body.action==="reopen"){
  out=await data(env,"ai_quote_requests","PATCH",filter("eq.approved"),
   {status:"reviewing",approved_by:null,approved_at:null,updated_at:now});
 }else if(body.action==="sent"){
  out=await data(env,"ai_quote_requests","PATCH",filter("eq.approved"),{status:"sent",updated_at:now});
  if(out.length)await data(env,"ai_chat_sessions","PATCH","?id=eq."+encodeURIComponent(out[0].session_id),{quote_status:"quoted",updated_at:now});
 }else if(body.action==="cancel"){
  out=await data(env,"ai_quote_requests","PATCH",filter("in.(pending_review,reviewing,approved)"),{status:"cancelled",updated_at:now});
 }else return json({error:"Unknown action"},400);
 if(!out.length)return json({error:"Request already changed. Refresh to review."},409);
 const q=out[0];
 // Return the stored (approved) content so the browser composes exactly what was approved.
 return json({id:q.id,status:q.status,email:q.email,email_subject:q.email_subject,email_body:q.email_body,quoted_price_aud:q.quoted_price_aud});
}
