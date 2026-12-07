import test from "node:test";
import assert from "node:assert/strict";
import {onRequestGet as chatGet,onRequestPost as chatPost,tidy,langOf,wantsPrice} from "../functions/api/ai/chat.js";
import {onRequestGet as adminGet,onRequestPatch as adminPatch} from "../functions/api/ai/admin/quotes.js";

const base = "https://feature-ai-live-chat.memory-lane-photography.pages.dev/api/ai/chat";
const enabledEnv = {
 AI_CHAT_ENABLED:"true", OPENAI_API_KEY:"fake", SUPABASE_URL:"https://livorstsjtixdgksuzou.supabase.co",
 SUPABASE_SECRET_KEY:"fake", SUPABASE_PUBLISHABLE_KEY:"fake",
 TURNSTILE_SECRET_KEY:"fake", AI_CHAT_TURNSTILE_SITE_KEY:"fake"
};

test("unconfigured chat stays disabled",async()=>{
 const response=await chatGet({request:new Request(base),env:{}});
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{enabled:false});
});
test("unconfigured chat refuses messages",async()=>{
 const response=await chatPost({request:new Request(base,{method:"POST"}),env:{}});
 assert.equal(response.status,503);
});
test("configured chat advertises only the Turnstile site key",async()=>{
 const response=await chatGet({request:new Request(base),env:enabledEnv});
 const body=await response.json();assert.equal(body.enabled,true);
 assert.equal(body.turnstileSiteKey,"fake");
 assert.equal(JSON.stringify(body).includes("SERVICE_ROLE"),false);
});
test("chat refuses an invalid request origin before any network call",async()=>{
 const request=new Request(base,{method:"POST",headers:{Origin:"https://attacker.example","Content-Type":"application/json"},body:JSON.stringify({message:"hello"})});
 const response=await chatPost({request,env:enabledEnv});
 assert.equal(response.status,403);
});
test("chat refuses a non-JSON body",async()=>{
 const request=new Request(base,{method:"POST",headers:{Origin:"https://feature-ai-live-chat.memory-lane-photography.pages.dev","Content-Type":"text/plain"},body:"hi"});
 const response=await chatPost({request,env:enabledEnv});
 assert.equal(response.status,415);
});
test("admin API refuses missing configuration",async()=>{
 const response=await adminGet({request:new Request(base),env:{}});
 assert.equal(response.status,503);
});
test("admin API denies requests without an authenticated session",async()=>{
 const response=await adminGet({request:new Request(base),env:enabledEnv});
 assert.equal(response.status,403);
});
test("admin draft changes reject cross-origin requests",async()=>{
 const request=new Request(base,{method:"PATCH",headers:{Origin:"https://attacker.example"}});
 const response=await adminPatch({request,env:enabledEnv});
 assert.equal(response.status,403);
});

test("public production hostname cannot enable staged AI chat",async()=>{
 const r=await chatGet({request:new Request("https://memorylaneadelaide.com/api/ai/chat"),env:enabledEnv});
 assert.deepEqual(await r.json(),{enabled:false});
});
test("preview refuses accidentally configured production database",async()=>{
 const r=await chatGet({request:new Request(base),env:{...enabledEnv,SUPABASE_URL:"https://dwqnbzugacobmmjbcswr.supabase.co"}});
 assert.deepEqual(await r.json(),{enabled:false});
});
test("verified bot challenge still obeys an atomic per-IP rate limit before AI call",async()=>{
 const original=globalThis.fetch;
 const destinations=[];
 try {
   globalThis.fetch=async(input)=>{
     const target=String(input);destinations.push(target);
     if(target.includes("challenges.cloudflare.com/turnstile"))
       return new Response(JSON.stringify({success:true,hostname:"feature-ai-live-chat.memory-lane-photography.pages.dev"}),{status:200});
     if(target.endsWith("/rest/v1/rpc/ai_chat_claim_rate_limit"))
       return new Response("false",{status:200});
     throw Error("Unexpected network call: "+target);
   };
   const r=await chatPost({
     request:new Request(base,{method:"POST",headers:{Origin:"https://feature-ai-live-chat.memory-lane-photography.pages.dev",
       "Content-Type":"application/json","CF-Connecting-IP":"192.0.2.10"},
       body:JSON.stringify({message:"Could you give me a quote?",turnstileToken:"A".repeat(60)})}),
     env:enabledEnv
   });
   assert.equal(r.status,429);
   assert.equal(destinations.length,2);
   assert.equal(destinations.some(x=>x.includes("api.openai.com")),false);
 } finally {globalThis.fetch=original;}
});

test("details added after a quote request refresh the open request's review context",async()=>{
 const original=globalThis.fetch;
 const calls=[];
 try {
   globalThis.fetch=async(input,init={})=>{
     const target=String(input),method=init.method||"GET";
     calls.push({target,method,body:init.body});
     if(target.includes("challenges.cloudflare.com/turnstile"))
       return new Response(JSON.stringify({success:true,hostname:"feature-ai-live-chat.memory-lane-photography.pages.dev"}));
     if(target.endsWith("/rpc/ai_chat_claim_rate_limit"))return new Response("true");
     if(target.includes("/ai_chat_sessions"))
       return new Response(JSON.stringify([{id:"s1",persona:"Alex",quote_status:"pending_review"}]));
     if(target.includes("/ai_chat_messages")&&method==="GET")
       return new Response(JSON.stringify([{role:"user",body:"How much is a family shoot?"},{role:"assistant",body:"Email?"},
         {role:"user",body:"test.client@example.com"},{role:"assistant",body:"Passed to the studio."}]));
     if(target.includes("/ai_chat_messages"))return new Response("[]");
     if(target.includes("/ai_policy_versions"))return new Response("[]");
     if(target.includes("api.openai.com"))
       return new Response(JSON.stringify({output:[{content:[{type:"output_text",text:"The owner confirms availability."}]}]}));
     if(target.includes("/ai_quote_requests")&&method==="PATCH")return new Response("[]");
     throw Error("Unexpected network call: "+method+" "+target);
   };
   const r=await chatPost({
     request:new Request(base,{method:"POST",headers:{Origin:"https://feature-ai-live-chat.memory-lane-photography.pages.dev",
       "Content-Type":"application/json","CF-Connecting-IP":"192.0.2.11"},
       body:JSON.stringify({message:"Can you book me in for Saturday 10am?",token:"B".repeat(60),turnstileToken:"A".repeat(60)})}),
     env:enabledEnv
   });
   assert.equal(r.status,200);
   const patch=calls.find(c=>c.method==="PATCH"&&c.target.includes("/ai_quote_requests"));
   assert.ok(patch,"open quote request should be refreshed");
   assert.match(patch.target,/status=in\.\(pending_review,reviewing\)/);
   assert.match(JSON.parse(patch.body).context_excerpt,/Saturday 10am/);
 } finally {globalThis.fetch=original;}
});

test("tidy removes dash connectors and bold markup from model replies",()=>{
 assert.equal(tidy("We shoot families — and couples – across Adelaide."),"We shoot families, and couples, across Adelaide.");
 assert.equal(tidy("Our **mini session** is short -- about 30 minutes."),"Our mini session is short, about 30 minutes.");
 assert.equal(tidy("Family-friendly, well-lit studio."),"Family-friendly, well-lit studio.");
});

test("conversation language follows the customer, including email-only messages",()=>{
 assert.equal(langOf(["tôi muốn book 1 buổi chụp hình cho gia đình"]),"vi");
 assert.equal(langOf(["chào bạn","Vi khanhvi1122@gmail.com"]),"vi");
 assert.equal(langOf(["chào bạn","in CBD on 10 December, can you suggest a place?"]),"en");
 assert.equal(langOf(["hi"]),"en");
 assert.equal(wantsPrice("giá bao nhiêu vậy bạn"),true);
 assert.equal(wantsPrice("chụp gia đình mất bao nhiêu tiền"),true);
 assert.equal(wantsPrice("đánh giá của khách thế nào"),false);
});

import {busyLines,isFresh} from "../functions/api/ai/chat.js";
test("busy times are shown in Adelaide time and only when the calendar sync is fresh",()=>{
 const now=new Date("2026-12-07T02:00:00Z");
 const rows=[
  {starts_at:"2026-12-13T23:30:00Z",ends_at:"2026-12-14T01:30:00Z"},
  {starts_at:"2026-12-19T13:30:00Z",ends_at:"2026-12-20T13:30:00Z"},
  {starts_at:"2026-12-01T00:00:00Z",ends_at:"2026-12-01T01:00:00Z"}];
 const lines=busyLines(rows,"2026-12-07T01:00:00Z",now);
 assert.equal(lines.length,2,"past blocks are dropped");
 assert.match(lines[0],/14 Dec 2026: 10:00\s?am to 12:00\s?pm/i);
 assert.match(lines[1],/20 Dec 2026: all day/);
 assert.deepEqual(busyLines(rows,"2026-12-05T00:00:00Z",now),[],"stale sync means no availability claims");
 assert.deepEqual(busyLines(rows,null,now),[]);
});

test("multi-day trips read as one span and Postgres sync times parse",()=>{
 const now=new Date("2026-12-07T03:00:00Z");
 const lines=busyLines([{starts_at:"2027-01-29T23:45:00Z",ends_at:"2027-02-20T22:20:00Z"}],"2026-12-07 02:48:33.748394+00",now);
 assert.equal(lines.length,1);
 assert.match(lines[0],/^Sat,? 30 Jan 2027: unavailable from 10:15\s?am until Sun,? 21 Feb 2027 8:50\s?am$/i);
 assert.ok(isFresh("2026-12-07 02:48:33.748394+00",now));
 assert.ok(!isFresh("garbage",now));
});

import {mentionedDates,dateFacts} from "../functions/api/ai/chat.js";
test("dates the customer mentions are checked by code, not by the model",()=>{
 const now=new Date("2026-12-07T12:00:00Z");
 assert.deepEqual(mentionedDates("Mình muốn chụp ngày 10/2 được không?",now),["2027-02-10"]);
 assert.deepEqual(mentionedDates("còn 15/12 thì sao",now),["2026-12-15"]);
 assert.deepEqual(mentionedDates("ngày 3 tháng 1 nhé",now),["2027-01-03"]);
 assert.deepEqual(mentionedDates("How about 14th Feb or March 2nd 2027?",now),["2027-02-14","2027-03-02"]);
 assert.deepEqual(mentionedDates("1.5 hours, 25 photos",now),[],"1.5 is not a date");
 const trip=[{starts_at:"2027-01-29T23:45:00Z",ends_at:"2027-02-20T22:20:00Z"}];
 const f=dateFacts("Mình muốn chụp ngày 10/2 được không?",trip,now);
 assert.match(f[0],/Wednesday,? 10 February 2027: NOT AVAILABLE/);
 assert.match(f[0],/Nearest free days: .*(28 January|21 February|22 February)/);
 assert.match(dateFacts("15/12?",trip,now)[0],/15 December 2026: FREE/);
 assert.match(dateFacts("30/1",trip,now)[0],/30 January 2027: PARTLY BOOKED\. Free only 7:00\s?am to 9:45\s?am/i);
 assert.match(dateFacts("21/2",trip,now)[0],/21 February 2027: PARTLY BOOKED\. Free only 9:20\s?am to 9:00\s?pm/i);
});
