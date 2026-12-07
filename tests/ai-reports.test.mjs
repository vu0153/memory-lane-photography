import test from "node:test";
import assert from "node:assert/strict";
import {buildReports,onRequestGet} from "../functions/api/ai/admin/reports.js";
import {buildFinance} from "../functions/api/ai/admin/finance.js";

const now=new Date().toISOString();
const base={sessions:[{created_at:now},{created_at:"2020-01-01T00:00:00Z"}],tasks:[],changes:[],deptReports:[],
 registry:[{slug:"customer_service",launch_state:"preview"},{slug:"booking",launch_state:"preview"},{slug:"finance",launch_state:"planned"}]};

test("reports count only real data and never invent activity for planned departments",()=>{
 const quotes=[
  {id:"00000000-0000-4000-8000-0000000000a1",email:"vivienne.vu@example.com",status:"booked",quoted_price_aud:"285.00",booking_reference:"ML-2026-1631",package:{client_name:"Vivienne",details:{date:"10/12/2026",location:"State Library"}},created_at:now},
  {id:"00000000-0000-4000-8000-0000000000a2",email:"a@example.com",status:"pending_review",created_at:now}];
 const finance=buildFinance({aiQuotes:quotes,today:"2026-12-07"});
 const r=buildReports({...base,locale:"en-AU",quotes,finance,today:"2026-12-07"});
 assert.match(r.customer_service.lines[0],/1 visitor on the website chat this week/);
 assert.match(r.customer_service.lines[3],/1 of 1 sent quotes became bookings \(100%\)/);
 assert.equal(r.booking.upcoming[0].ref,"ML-2026-1631");
 assert.equal(r.booking.upcoming[0].name,"Vivienne");
 assert.equal(r.booking.upcoming[0].note,"no deposit yet");
 assert.equal(r.finance.state,"planned");
 assert.match(r.finance.lines[0],/isn't running yet/);
 assert.doesNotMatch(JSON.stringify(r),/example\.com/,"reports must not expose customer emails");
});

test("website-form bookings reach Booking, Customer Service and Atlas; department alerts roll up",()=>{
 const old=new Date(Date.now()-3*864e5).toISOString();
 const bookings=[
  {id:"00000000-0000-4000-8000-000000000001",created_at:old,full_name:"Chloe",service_type:"Family",preferred_date:"2026-12-14",status:"booked",quoted_price:"320"},
  {id:"00000000-0000-4000-8000-000000000002",created_at:old,full_name:"Noah",service_type:"Portrait",preferred_date:null,status:"new",quoted_price:null}];
 const registry=[...base.registry.filter(x=>x.slug!=="finance"),{slug:"finance",launch_state:"preview"}];
 const finance=buildFinance({bookings,today:"2026-12-07"});
 const tasks=[{agent_slug:"booking",title:"Check Chloe's location",status:"completed",result:"Henley Beach, confirmed"},{agent_slug:"finance",title:"x",status:"proposed"}];
 const r=buildReports({...base,registry,tasks,locale:"en-AU",quotes:[],finance,bookings,today:"2026-12-07"});
 assert.match(r.booking.lines[0],/1 upcoming booked session\(s\): 0 from AI chat, 1 from the website form/);
 assert.equal(r.booking.upcoming[0].name,"Chloe");
 assert.equal(r.booking.tasks[0].result,"Henley Beach, confirmed");
 assert.ok(r.customer_service.alerts.some(a=>a.startsWith("Noah")));
 assert.ok(r.finance.alerts.some(a=>a.startsWith("Chloe")));
 assert.match(r.manager.lines[1],/1 upcoming session/);
 assert.match(r.manager.lines[2],/A\$320 still to collect/);
 assert.ok(r.manager.alerts.some(a=>/alert\(s\) across Sophie, Ben and Felix/.test(a)));
 assert.ok(r.manager.alerts.some(a=>/Task proposals/.test(a)));
});

test("reports speak Vietnamese for Vietnamese owners and flag waiting change requests",()=>{
 const r=buildReports({...base,locale:"vi-VN",quotes:[],changes:[{status:"proposed"}]});
 assert.match(r.manager.lines.at(-1),/Thay đổi hệ thống: 1 chờ duyệt/);
 assert.equal(r.manager.alerts.length,1);
});

test("reports API is unavailable outside the Preview host",async()=>{
 const r=await onRequestGet({request:new Request("https://memorylaneadelaide.com/api/ai/admin/reports"),env:{}});
 assert.equal(r.status,404);
});
