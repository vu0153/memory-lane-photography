import test from "node:test";
import assert from "node:assert/strict";
import {onRequestPatch} from "../functions/api/ai/admin/quotes.js";

const origin="https://feature-ai-live-chat.memory-lane-photography.pages.dev";
const env={SUPABASE_URL:"https://livorstsjtixdgksuzou.supabase.co",SUPABASE_SECRET_KEY:"fake",SUPABASE_PUBLISHABLE_KEY:"fake"};
const id="11111111-2222-4333-8444-555555555555";
const admin="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

// Minimal fake Supabase: one quote row, applies PATCH only when the status filter matches.
function fakeDb(row){
 const calls=[];
 const fetch=async(input,init={})=>{
  const url=new URL(String(input)),method=init.method||"GET";
  calls.push({path:url.pathname,search:decodeURIComponent(url.search),method,body:init.body&&JSON.parse(init.body)});
  if(url.pathname==="/auth/v1/user")return new Response(JSON.stringify({id:admin}));
  if(url.pathname.endsWith("/admin_users"))return new Response(JSON.stringify([{user_id:admin}]));
  if(url.pathname.endsWith("/ai_chat_sessions"))return new Response("[]");
  if(url.pathname.endsWith("/ai_quote_requests")){
   const s=decodeURIComponent(url.search);
   const m=s.match(/status=(eq\.([a-z_]+)|in\.\(([a-z_,]+)\))/);
   const allowed=m?(m[2]?[m[2]]:m[3].split(",")):null;
   const hit=allowed?allowed.includes(row.status):true;
   if(method==="GET")return new Response(JSON.stringify(hit?[row]:[]));
   if(method==="PATCH"){if(!hit)return new Response("[]");Object.assign(row,JSON.parse(init.body));return new Response(JSON.stringify([row]));}
  }
  throw Error("Unexpected call "+method+" "+url);
 };
 return {fetch,calls};
}
async function patch(row,payload){
 const db=fakeDb(row),original=globalThis.fetch;globalThis.fetch=db.fetch;
 try{
  const r=await onRequestPatch({env,request:new Request(origin+"/api/ai/admin/quotes",{method:"PATCH",
   headers:{Origin:origin,Authorization:"Bearer x","Content-Type":"application/json"},body:JSON.stringify({id,...payload})})});
  return {status:r.status,body:await r.json(),calls:db.calls,row};
 }finally{globalThis.fetch=original;}
}
const draft=()=>({id,session_id:"s1",status:"reviewing",email:"test.client@example.com",
 quoted_price_aud:450,email_subject:"Your quote",email_body:"Your family session is $450."});

test("approve locks a saved draft, records the approver and returns the stored content",async()=>{
 const r=await patch(draft(),{action:"approve"});
 assert.equal(r.status,200);
 assert.equal(r.row.status,"approved");
 assert.equal(r.row.approved_by,admin);
 assert.equal(r.body.email_body,"Your family session is $450.");
 assert.equal(r.calls.some(c=>/mail|resend|smtp/i.test(c.path)),false,"no email provider is ever called");
});

test("approve refuses unsaved or incomplete drafts",async()=>{
 assert.equal((await patch({...draft(),status:"pending_review"},{action:"approve"})).status,409);
 assert.equal((await patch({...draft(),quoted_price_aud:null},{action:"approve"})).status,400);
 assert.equal((await patch({...draft(),email:"bad<script>@x"},{action:"approve"})).status,400);
});

test("approved content cannot be edited as a draft until reopened",async()=>{
 const r=await patch({...draft(),status:"approved"},{status:"reviewing",quoted_price_aud:1,email_subject:"x",email_body:"y"});
 assert.equal(r.status,409);
 assert.equal(r.row.email_body,"Your family session is $450.");
 const reopened=await patch({...draft(),status:"approved",approved_by:admin},{action:"reopen"});
 assert.equal(reopened.row.status,"reviewing");
 assert.equal(reopened.row.approved_by,null);
});

test("sent only follows approval and marks the chat session as quoted",async()=>{
 assert.equal((await patch(draft(),{action:"sent"})).status,409);
 const r=await patch({...draft(),status:"approved"},{action:"sent"});
 assert.equal(r.row.status,"sent");
 assert.ok(r.calls.some(c=>c.path.endsWith("/ai_chat_sessions")&&c.method==="PATCH"&&c.body.quote_status==="quoted"));
});

test("closed requests cannot be cancelled again and unknown actions are rejected",async()=>{
 assert.equal((await patch({...draft(),status:"sent"},{action:"cancel"})).status,409);
 assert.equal((await patch(draft(),{action:"send_now"})).status,400);
});
