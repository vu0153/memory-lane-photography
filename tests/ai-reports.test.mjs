import test from "node:test";
import assert from "node:assert/strict";
import {buildReports,onRequestGet} from "../functions/api/ai/admin/reports.js";

const now=new Date().toISOString();
const base={sessions:[{created_at:now},{created_at:"2020-01-01T00:00:00Z"}],tasks:[],changes:[],deptReports:[],
 registry:[{slug:"customer_service",launch_state:"preview"},{slug:"booking",launch_state:"preview"},{slug:"finance",launch_state:"planned"}]};

test("reports count only real data and never invent activity for planned departments",()=>{
 const r=buildReports({...base,locale:"en-AU",quotes:[
  {email:"vivienne.vu@example.com",status:"booked",quoted_price_aud:"285.00",booking_reference:"ML-2026-1631",package:{details:{date:"10 Dec",time:"6:30pm",location:"State Library"}},created_at:now},
  {email:"a@example.com",status:"pending_review",created_at:now}]});
 assert.match(r.customer_service.lines[0],/1 visitor this week/);
 assert.match(r.customer_service.lines[2],/1 of 1 sent quotes became bookings \(100%\)/);
 assert.equal(r.booking.upcoming[0].ref,"ML-2026-1631");
 assert.equal(r.booking.upcoming[0].name,"Vivienne");
 assert.equal(r.finance.state,"planned");
 assert.match(r.finance.lines[0],/isn't running yet/);
 assert.match(r.finance.lines[1],/A\$285 in confirmed bookings \(quoted, not paid\)/);
 assert.doesNotMatch(JSON.stringify(r),/example\.com/,"reports must not expose customer emails");
});

test("reports speak Vietnamese for Vietnamese owners and flag waiting change requests",()=>{
 const r=buildReports({...base,locale:"vi-VN",quotes:[],changes:[{status:"proposed"}]});
 assert.match(r.manager.lines[2],/1 đề xuất thay đổi chờ bạn duyệt/);
 assert.equal(r.manager.alerts.length,1);
});

test("reports API is unavailable outside the Preview host",async()=>{
 const r=await onRequestGet({request:new Request("https://memorylaneadelaide.com/api/ai/admin/reports"),env:{}});
 assert.equal(r.status,404);
});
