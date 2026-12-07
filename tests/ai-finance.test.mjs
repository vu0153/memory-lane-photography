import test from "node:test";
import assert from "node:assert/strict";
import {buildFinance,mapAiQuote,isoDate,validatePayment,onRequestGet,onRequestPost} from "../functions/api/ai/admin/finance.js";
import {buildReports} from "../functions/api/ai/admin/reports.js";

const B=(id,status,price,date,name="Client "+id)=>({id:"00000000-0000-4000-8000-00000000000"+id,created_at:"2026-11-01T00:00:00Z",full_name:name,service_type:"Portrait",preferred_date:date,status,quoted_price:price});
const P=(id,kind,amount,paid_on="2026-12-01",source="booking")=>({source,source_id:"00000000-0000-4000-8000-00000000000"+id,kind,amount_aud:String(amount),paid_on});

test("isoDate reads Australian day-first dates and rejects nonsense",()=>{
 assert.equal(isoDate("10/12/2026"),"2026-12-10");
 assert.equal(isoDate("2026-12-10"),"2026-12-10");
 assert.equal(isoDate("13/13/2026"),null);
 assert.equal(isoDate("next Friday"),null);
});

test("AI quotes map onto the old dashboard statuses",()=>{
 const q={id:"0a55a5a8-aca9-4d1b-a623-a043cb82736a",email:"khanhvi@example.com",status:"negotiating",quoted_price_aud:"285.00",
  package:{client_name:"Vivienne",service_label:"family",duration:"1.5 hours",images:25,details:{date:"10/12/2026",location:"State Library"}},created_at:"2026-12-06T00:00:00Z"};
 const r=mapAiQuote(q,"2026-12-07");
 assert.equal(r.id,"ai:"+q.id);assert.equal(r.status,"quoted");assert.equal(r.full_name,"Vivienne");
 assert.equal(r.service_type,"Family");assert.equal(r.preferred_date,"2026-12-10");assert.equal(r.quoted_price,285);
 assert.equal(mapAiQuote({...q,status:"booked"},"2026-12-07").status,"booked");
 assert.equal(mapAiQuote({...q,status:"booked"},"2026-12-11").status,"completed");
 assert.equal(mapAiQuote({...q,status:"lost"}).status,"cancelled");
 assert.equal(mapAiQuote({...q,package:{}}).full_name,"Khanhvi");
});

test("finance totals, balances and alerts",()=>{
 const f=buildFinance({today:"2026-12-07",
  bookings:[B(1,"completed",2400,"2026-11-14","Liam"),B(2,"booked",320,"2026-12-14","Chloe"),B(3,"booked",780,"2026-12-19","Cafe"),
            B(4,"quoted",260,"2027-01-09"),B(5,"cancelled",400,"2026-12-30"),B(6,"completed",220,"2026-07-20")],
  aiQuotes:[{id:"00000000-0000-4000-8000-000000000009",email:"v@example.com",status:"sent",quoted_price_aud:"285",package:{},created_at:"2026-12-06T00:00:00Z"}],
  payments:[P(1,"deposit",800,"2026-09-10"),P(1,"balance",1000),P(3,"deposit",200),P(6,"full",220,"2026-07-20"),P(6,"refund",20,"2026-12-02")]});
 assert.equal(f.summary.received,2200);
 assert.equal(f.summary.received_month,1180);
 assert.equal(f.summary.outstanding,600+320+580+20);
 assert.equal(f.summary.pipeline,260+285);
 assert.equal(f.summary.jobs,4);
 assert.equal(f.rows.length,1);
 assert.ok(!f.report.alerts.some(a=>a.includes("deposit")),"the studio takes no deposit, so no deposit alerts");
 assert.ok(f.report.alerts.some(a=>a.startsWith("Liam")&&a.includes("A$600")));
 const vi=buildFinance({today:"2026-12-07",bookings:[B(2,"booked",320,"2026-12-14","Chloe")],locale:"vi-VN"});
 assert.match(vi.report.lines[0],/Đã nhận/);
});

test("payment validation",()=>{
 const ok={source:"booking",source_id:"00000000-0000-4000-8000-000000000001",kind:"deposit",amount:"150.50",paid_on:"2026-12-07",method:"payid"};
 assert.equal(validatePayment(ok,"2026-12-07"),null);
 assert.ok(validatePayment({...ok,amount:"-5"},"2026-12-07"));
 assert.ok(validatePayment({...ok,amount:"1.234"},"2026-12-07"));
 assert.ok(validatePayment({...ok,paid_on:"2026-12-08"},"2026-12-07"));
 assert.ok(validatePayment({...ok,kind:"tip"},"2026-12-07"));
 assert.ok(validatePayment({...ok,source:"invoice"},"2026-12-07"));
 assert.equal(validatePayment({...ok,source_id:42},"2026-12-07"),null,"production bookings have numeric ids");
 assert.ok(validatePayment({...ok,source:"ai_quote",source_id:"42"},"2026-12-07"),"AI quotes always use uuids");
 assert.ok(validatePayment({...ok,source_id:"1; drop table"},"2026-12-07"));
});

test("Felix reports live once finance is in preview",()=>{
 const base={quotes:[],sessions:[],tasks:[],changes:[],deptReports:[],locale:"en-AU"};
 const finance=buildFinance({today:"2026-12-07",bookings:[B(2,"booked",320,"2026-12-14","Chloe")]});
 const live=buildReports({...base,registry:[{slug:"finance",launch_state:"preview"}],finance});
 assert.equal(live.finance.head,"Felix");assert.equal(live.finance.open,"finance");
 assert.match(live.finance.lines[1],/1 booked job/);
 const planned=buildReports({...base,registry:[{slug:"finance",launch_state:"planned"}],finance});
 assert.match(planned.finance.lines[0],/isn't running yet/);
});

test("finance API refuses outside Preview and cross-origin writes",async()=>{
 const env={SUPABASE_URL:"https://livorstsjtixdgksuzou.supabase.co",SUPABASE_SECRET_KEY:"x",SUPABASE_PUBLISHABLE_KEY:"y"};
 assert.equal((await onRequestGet({request:new Request("https://memorylaneadelaide.com/api/ai/admin/finance"),env})).status,404);
 const r=await onRequestPost({request:new Request("https://feature-ai-live-chat.memory-lane-photography.pages.dev/api/ai/admin/finance",
  {method:"POST",headers:{Origin:"https://evil.example"},body:"{}"}),env});
 assert.equal(r.status,403);
});
